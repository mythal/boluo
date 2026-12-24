use rusty_s3::{Bucket, Credentials, UrlStyle};
use std::sync::OnceLock;

pub(crate) struct StorageConfig {
    pub(crate) endpoint_url: Option<String>,
    pub(crate) public_endpoint_url: Option<String>,
    pub(crate) bucket_name: Option<String>,
    pub(crate) access_key_id: Option<String>,
    pub(crate) secret_access_key: Option<String>,
}

pub(crate) struct Storage {
    bucket: Option<Bucket>,
    public_bucket: Option<Bucket>,
    credentials: Option<Credentials>,
    client: OnceLock<reqwest::Client>,
}

fn build_bucket(endpoint: &str, name: String, env_name: &str) -> Bucket {
    let url = endpoint
        .parse()
        .unwrap_or_else(|err| panic!("Invalid {env_name}: {err}"));
    Bucket::new(url, UrlStyle::Path, name, "auto").expect("Failed to initialize S3 bucket config")
}

impl Storage {
    pub(crate) fn new(config: StorageConfig) -> Self {
        let public_endpoint_url = config
            .public_endpoint_url
            .filter(|url| !url.trim().is_empty());
        let (bucket, public_bucket) = match (config.endpoint_url, config.bucket_name) {
            (None, None) => {
                if public_endpoint_url.is_some() {
                    panic!("S3_PUBLIC_ENDPOINT_URL requires S3_ENDPOINT_URL and S3_BUCKET_NAME");
                }
                (None, None)
            }
            (Some(endpoint), Some(name)) => {
                let bucket = build_bucket(&endpoint, name.clone(), "S3_ENDPOINT_URL");
                let public_bucket = public_endpoint_url.map(|public_endpoint| {
                    build_bucket(&public_endpoint, name, "S3_PUBLIC_ENDPOINT_URL")
                });
                (Some(bucket), public_bucket)
            }
            _ => panic!("S3_ENDPOINT_URL and S3_BUCKET_NAME must be configured together"),
        };
        let credentials = match (config.access_key_id, config.secret_access_key) {
            (None, None) => None,
            (Some(key), Some(secret)) => Some(Credentials::new(key, secret)),
            _ => panic!("S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be configured together"),
        };
        if bucket.is_some() != credentials.is_some() {
            panic!("S3 bucket and credentials must be configured together");
        }
        Self {
            bucket,
            public_bucket,
            credentials,
            client: OnceLock::new(),
        }
    }

    pub(crate) fn disabled() -> Self {
        Self::new(StorageConfig {
            endpoint_url: None,
            public_endpoint_url: None,
            bucket_name: None,
            access_key_id: None,
            secret_access_key: None,
        })
    }

    pub(crate) fn is_configured(&self) -> bool {
        self.bucket.is_some()
    }

    pub(crate) fn bucket(&self) -> &Bucket {
        self.bucket.as_ref().expect("S3 storage is not configured")
    }

    /// Returns the bucket configured for browser-facing presigned URLs, falling
    /// back to the server endpoint bucket when `S3_PUBLIC_ENDPOINT_URL` is unset.
    pub(crate) fn public_bucket(&self) -> &Bucket {
        self.public_bucket
            .as_ref()
            .or(self.bucket.as_ref())
            .expect("S3 storage is not configured")
    }

    pub(crate) fn credentials(&self) -> &Credentials {
        self.credentials
            .as_ref()
            .expect("S3 storage is not configured")
    }

    pub(crate) fn client(&self) -> &reqwest::Client {
        self.client.get_or_init(|| {
            crate::http_client::builder()
                .build()
                .expect("Failed to build the storage HTTP client")
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_config(public_endpoint_url: Option<&str>) -> StorageConfig {
        StorageConfig {
            endpoint_url: Some("http://minio:9000".to_string()),
            public_endpoint_url: public_endpoint_url.map(str::to_string),
            bucket_name: Some("boluo".to_string()),
            access_key_id: Some("access-key".to_string()),
            secret_access_key: Some("secret-key".to_string()),
        }
    }

    #[test]
    fn public_bucket_falls_back_to_internal_endpoint_when_unset_or_blank() {
        for public_endpoint in [None, Some(""), Some("   ")] {
            let storage = Storage::new(base_config(public_endpoint));
            assert_eq!(
                storage.bucket().base_url().as_str(),
                "http://minio:9000/boluo/"
            );
            assert_eq!(
                storage.public_bucket().base_url().as_str(),
                "http://minio:9000/boluo/"
            );
        }
    }

    #[test]
    fn public_bucket_uses_separate_public_endpoint_when_configured() {
        let storage = Storage::new(base_config(Some("https://s3.example.com")));
        assert_eq!(
            storage.bucket().base_url().as_str(),
            "http://minio:9000/boluo/"
        );
        assert_eq!(
            storage.public_bucket().base_url().as_str(),
            "https://s3.example.com/boluo/"
        );
    }

    #[test]
    #[should_panic(expected = "S3_PUBLIC_ENDPOINT_URL requires S3_ENDPOINT_URL and S3_BUCKET_NAME")]
    fn rejects_public_endpoint_without_s3_endpoint() {
        Storage::new(StorageConfig {
            endpoint_url: None,
            public_endpoint_url: Some("https://s3.example.com".to_string()),
            bucket_name: None,
            access_key_id: None,
            secret_access_key: None,
        });
    }
}
