use std::collections::BTreeMap;
use std::path::PathBuf;

use compact_str::CompactString;
use foyer::{
    BlockEngineConfig, CacheBuilder, Compression, DeviceBuilder, FsDeviceBuilder, HybridCache,
    HybridCacheBuilder, HybridCachePolicy, RecoverMode, Source,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::entries::models::{EntryComponent, EntryComponentsSnapshot};

pub(crate) const DEFAULT_MEMORY_CACHE_BYTES: usize = 16 * 1024 * 1024;
pub(crate) const DEFAULT_DISK_CACHE_BYTES: usize = 512 * 1024 * 1024;
const DISK_CACHE_BLOCK_BYTES: usize = 4 * 1024 * 1024;
const DISK_CACHE_BUFFER_POOL_BYTES: usize = 4 * 1024 * 1024;
const DISK_CACHE_SUBMIT_QUEUE_BYTES: usize = 8 * 1024 * 1024;
const DISK_CACHE_INDEXER_SHARDS: usize = 16;
const ENTRY_COMPONENTS: &str = "entry_components";

#[derive(Debug, Clone)]
pub(crate) struct HybridCacheConfig {
    pub(crate) memory_capacity: usize,
    pub(crate) disk_capacity: usize,
    pub(crate) disk_path: PathBuf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
struct CacheKey {
    entry_id: Uuid,
    components_version: Uuid,
}

/// Stored as JSON because the disk cache's bincode cannot encode the components.
#[derive(Debug, Serialize, Deserialize)]
struct CachedComponents(#[serde(with = "json_bytes")] EntryComponentsSnapshot);

mod json_bytes {
    use serde::de::{DeserializeOwned, Error as _, Visitor};
    use serde::ser::Error as _;
    use serde::{Deserializer, Serialize, Serializer};

    pub(super) fn serialize<T: Serialize, S: Serializer>(
        value: &T,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        let bytes = sonic_rs::to_vec(value).map_err(S::Error::custom)?;
        serializer.serialize_bytes(&bytes)
    }

    pub(super) fn deserialize<'de, T: DeserializeOwned, D: Deserializer<'de>>(
        deserializer: D,
    ) -> Result<T, D::Error> {
        let bytes = deserializer.deserialize_byte_buf(BytesVisitor)?;
        sonic_rs::from_slice(&bytes).map_err(D::Error::custom)
    }

    struct BytesVisitor;

    impl<'de> Visitor<'de> for BytesVisitor {
        type Value = Vec<u8>;

        fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
            formatter.write_str("JSON bytes")
        }

        fn visit_bytes<E: serde::de::Error>(self, bytes: &[u8]) -> Result<Vec<u8>, E> {
            Ok(bytes.to_vec())
        }

        fn visit_byte_buf<E: serde::de::Error>(self, bytes: Vec<u8>) -> Result<Vec<u8>, E> {
            Ok(bytes)
        }
    }
}

type MemoryPayloadCache = foyer::Cache<CacheKey, CachedComponents>;
type HybridPayloadCache = HybridCache<CacheKey, CachedComponents>;

enum Backend {
    MemoryOnly(MemoryPayloadCache),
    Hybrid(HybridPayloadCache),
}

#[derive(Debug, thiserror::Error)]
pub(crate) enum Error {
    #[error(transparent)]
    Database(#[from] sqlx::Error),
    #[error("failed to load a Space payload: {0}")]
    Load(#[from] foyer::Error),
}

pub(crate) struct SpacePayloadCache {
    backend: Backend,
}

impl SpacePayloadCache {
    pub(crate) fn memory_only(capacity: usize) -> Self {
        let cache = CacheBuilder::new(capacity)
            .with_weighter(cache_weight)
            .build();
        Self {
            backend: Backend::MemoryOnly(cache),
        }
    }

    pub(crate) async fn hybrid(config: HybridCacheConfig) -> Result<Self, foyer::Error> {
        std::fs::create_dir_all(&config.disk_path)?;

        let cache = build_hybrid_cache(&config).await?;
        tracing::info!(
            path = %config.disk_path.display(),
            memory_capacity = config.memory_capacity,
            disk_capacity = config.disk_capacity,
            "Space payload hybrid cache started"
        );
        Ok(Self {
            backend: Backend::Hybrid(cache),
        })
    }

    pub(crate) async fn entry_components(
        &self,
        db: &sqlx::PgPool,
        entry_id: Uuid,
        components_version: Uuid,
    ) -> Result<BTreeMap<CompactString, EntryComponent>, Error> {
        let key = CacheKey {
            entry_id,
            components_version,
        };
        let db = db.clone();
        let fetch_db = db.clone();
        let fetch = move || async move {
            EntryComponentsSnapshot::load(&fetch_db, entry_id)
                .await
                .map(CachedComponents)
        };

        let result = match &self.backend {
            Backend::MemoryOnly(cache) => cache
                .get_or_fetch(&key, fetch)
                .await
                .map(|entry| (entry.source(), entry.value().0.to_response())),
            Backend::Hybrid(cache) => cache
                .get_or_fetch(&key, fetch)
                .await
                .map(|entry| (entry.source(), entry.value().0.to_response())),
        };

        match result {
            Ok((source, components)) => {
                record_read(source);
                Ok(components)
            }
            Err(error) if error.kind() != foyer::ErrorKind::External => {
                record_storage_error();
                tracing::warn!(
                    event = "space_payload_cache.read_failed",
                    payload = ENTRY_COMPONENTS,
                    %error,
                    %entry_id,
                    %components_version,
                    "Space payload cache read failed; loading Entry components from PostgreSQL"
                );
                let snapshot = EntryComponentsSnapshot::load(&db, entry_id).await?;
                let components = snapshot.to_response();
                self.insert(key, CachedComponents(snapshot));
                record_read(Source::Outer);
                Ok(components)
            }
            Err(error) => Err(Error::Load(error)),
        }
    }

    fn insert(&self, key: CacheKey, components: CachedComponents) {
        match &self.backend {
            Backend::MemoryOnly(cache) => {
                cache.insert(key, components);
            }
            Backend::Hybrid(cache) => {
                cache.insert(key, components);
            }
        }
    }

    pub(crate) fn update_metrics(&self) {
        let (usage, entries, hybrid) = match &self.backend {
            Backend::MemoryOnly(cache) => (cache.usage(), cache.entries(), false),
            Backend::Hybrid(cache) => (cache.memory().usage(), cache.memory().entries(), true),
        };
        metrics::gauge!("boluo_server_space_payload_cache_memory_bytes").set(usage as f64);
        metrics::gauge!("boluo_server_space_payload_cache_memory_entries").set(entries as f64);
        metrics::gauge!("boluo_server_space_payload_cache_disk_enabled").set(hybrid as u8 as f64);

        // Keep idle-cache counters visible to metrics consumers.
        for result in ["memory", "disk", "database"] {
            metrics::counter!(
                "boluo_server_space_payload_cache_read_total",
                "payload" => ENTRY_COMPONENTS,
                "result" => result,
            )
            .absolute(0);
        }
        metrics::counter!(
            "boluo_server_space_payload_cache_storage_errors_total",
            "payload" => ENTRY_COMPONENTS,
        )
        .absolute(0);
    }

    pub(crate) async fn close(&self) -> Result<(), foyer::Error> {
        match &self.backend {
            Backend::MemoryOnly(_) => Ok(()),
            Backend::Hybrid(cache) => cache.close().await,
        }
    }
}

fn cache_weight(_key: &CacheKey, components: &CachedComponents) -> usize {
    components.0.estimated_memory_bytes().max(1)
}

fn record_storage_error() {
    metrics::counter!(
        "boluo_server_space_payload_cache_storage_errors_total",
        "payload" => ENTRY_COMPONENTS,
    )
    .increment(1);
}

fn record_read(source: Source) {
    let result = match source {
        Source::Memory => "memory",
        Source::Disk => "disk",
        Source::Outer => "database",
    };
    metrics::counter!(
        "boluo_server_space_payload_cache_read_total",
        "payload" => ENTRY_COMPONENTS,
        "result" => result
    )
    .increment(1);
}

async fn build_hybrid_cache(
    config: &HybridCacheConfig,
) -> Result<HybridPayloadCache, foyer::Error> {
    let device = FsDeviceBuilder::new(&config.disk_path)
        .with_capacity(config.disk_capacity)
        .build()?;
    HybridCacheBuilder::new()
        .with_name("space_payloads")
        .with_policy(HybridCachePolicy::WriteOnInsertion)
        .memory(config.memory_capacity)
        .with_weighter(cache_weight)
        .storage()
        .with_engine_config(
            BlockEngineConfig::new(device)
                .with_block_size(DISK_CACHE_BLOCK_BYTES)
                .with_buffer_pool_size(DISK_CACHE_BUFFER_POOL_BYTES)
                .with_submit_queue_size_threshold(DISK_CACHE_SUBMIT_QUEUE_BYTES)
                .with_indexer_shards(DISK_CACHE_INDEXER_SHARDS),
        )
        .with_recover_mode(RecoverMode::None)
        .with_compression(Compression::Lz4)
        .build()
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn hybrid_cache_uses_disk_but_starts_empty() {
        let path =
            std::env::temp_dir().join(format!("boluo-space-payload-cache-test-{}", Uuid::new_v4()));
        let config = HybridCacheConfig {
            memory_capacity: 1024 * 1024,
            disk_capacity: 64 * 1024 * 1024,
            disk_path: path.clone(),
        };
        let cache = SpacePayloadCache::hybrid(config.clone())
            .await
            .expect("start hybrid cache");
        let key = CacheKey {
            entry_id: Uuid::new_v4(),
            components_version: Uuid::new_v4(),
        };
        let component = EntryComponent {
            payload: shared_types::components::ComponentPayload::Json {
                schema_version: 1,
                data: serde_json::json!({ "cells": [[1, 2], { "text": "#" }] }),
            },
            version: Uuid::now_v7(),
            modified: time::OffsetDateTime::UNIX_EPOCH,
        };
        cache.insert(
            key,
            CachedComponents(EntryComponentsSnapshot::from_components(vec![(
                "experimental/grid-map".into(),
                component.clone(),
            )])),
        );
        let Backend::Hybrid(hybrid) = &cache.backend else {
            panic!("expected a hybrid cache");
        };
        hybrid.storage().wait().await;
        hybrid.memory().clear();
        let entry = hybrid
            .get(&key)
            .await
            .expect("read payload disk cache")
            .expect("payload disk cache entry");
        assert_eq!(entry.source(), Source::Disk);
        assert_eq!(
            entry.value().0.to_response().get("experimental/grid-map"),
            Some(&component)
        );
        cache.close().await.expect("close hybrid cache");
        drop(cache);

        let recovered = SpacePayloadCache::hybrid(config)
            .await
            .expect("recover hybrid cache");
        let Backend::Hybrid(hybrid) = &recovered.backend else {
            panic!("expected a hybrid cache");
        };
        let entry = hybrid
            .get(&key)
            .await
            .expect("read freshly initialized payload cache");
        assert!(entry.is_none());
        recovered.close().await.expect("close recovered cache");
        drop(recovered);
        std::fs::remove_dir_all(path).expect("remove hybrid cache test directory");
    }
}
