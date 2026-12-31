use std::sync::atomic::{AtomicU32, Ordering};

use bytes::Bytes;
use http_body_util::Full;
use hyper::Request;
use parking_lot::Mutex;
use uuid::Uuid;

use super::content::{self, NewUpdate};
use super::grid_map;
use super::kind::Compacted;
use super::models::{DocumentKind, DocumentMetadata};
use super::snapshots;
use crate::context::AppContext;
use crate::spaces::{AccessPolicy, ResourceAccess, Space, SpaceMember};

pub async fn create_user(pool: &sqlx::PgPool, name: &str) -> Uuid {
    let suffix = &Uuid::new_v4().simple().to_string()[..8];
    crate::users::User::register(
        pool,
        &format!("{name}_{suffix}@example.com"),
        &format!("{name}_{suffix}"),
        name,
        "DocumentPass123!",
    )
    .await
    .expect("failed to create user")
    .id
}

/// The creator is an ordinary member of a public Space owned by someone else.
pub async fn create_space(pool: &sqlx::PgPool) -> (Uuid, Uuid) {
    let owner = create_user(pool, "owner").await;
    let creator = create_user(pool, "creator").await;
    let space = Space::create(
        pool,
        format!("document_{}", &Uuid::new_v4().simple().to_string()[..8]),
        &owner,
        "documents".to_string(),
        None,
        Some("d20"),
    )
    .await
    .expect("failed to create Space");
    sqlx::query("UPDATE spaces SET is_public = TRUE WHERE id = $1")
        .bind(space.id)
        .execute(pool)
        .await
        .expect("failed to make Space public");
    SpaceMember::add_user(pool, &creator, &space.id)
        .await
        .expect("failed to add creator");
    (space.id, creator)
}

pub async fn create_document(
    pool: &sqlx::PgPool,
    space_id: Uuid,
    creator_id: Uuid,
    access_policy: AccessPolicy,
    access_channel_id: Option<Uuid>,
) -> DocumentMetadata {
    let mut transaction = pool.begin().await.expect("failed to begin transaction");
    let document = DocumentMetadata::create(
        &mut transaction,
        space_id,
        DocumentKind::Note,
        "Title".to_string(),
        vec!["tag".to_string()],
        vec!["keyword".to_string()],
        creator_id,
        ResourceAccess {
            access_policy,
            access_channel_id,
        },
    )
    .await
    .expect("failed to create Document");
    transaction
        .commit()
        .await
        .expect("failed to commit Document");
    document
}

pub async fn create_grid_map(
    pool: &sqlx::PgPool,
    space_id: Uuid,
    creator_id: Uuid,
    access: ResourceAccess,
) -> DocumentMetadata {
    let mut transaction = pool.begin().await.expect("failed to begin transaction");
    let document = DocumentMetadata::create(
        &mut transaction,
        space_id,
        DocumentKind::GridMap,
        "Map".to_string(),
        Vec::new(),
        Vec::new(),
        creator_id,
        access,
    )
    .await
    .expect("failed to create map");
    let initial = grid_map::default_initial_compacted();
    snapshots::insert_initial_snapshot(&mut transaction, document.id, &initial)
        .await
        .expect("failed to store the initial snapshot");
    transaction.commit().await.expect("failed to commit map");
    document
}

pub async fn request(
    ctx: &AppContext,
    user_id: Uuid,
    uri: String,
    body: serde_json::Value,
) -> Request<Full<Bytes>> {
    let session = crate::session::start(&ctx.db, user_id)
        .await
        .expect("failed to start session");
    let token = crate::session::token(ctx.signer(), &session.id);
    Request::builder()
        .uri(uri)
        .header(hyper::header::AUTHORIZATION, format!("Bearer {token}"))
        .body(Full::new(Bytes::from(body.to_string())))
        .expect("failed to build request")
}

/// Edits a note using the real Yjs bundle.
pub struct NoteEditor {
    client_id: u32,
    state: Mutex<Vec<u8>>,
}

/// rquickjs turns larger numbers into negative ones.
const PAST_THE_END: u32 = i32::MAX as u32;

static NEXT_CLIENT_ID: AtomicU32 = AtomicU32::new(CLIENT as u32 + 1);

impl NoteEditor {
    pub fn new() -> NoteEditor {
        NoteEditor {
            client_id: NEXT_CLIENT_ID.fetch_add(1, Ordering::Relaxed),
            state: Mutex::new(Vec::new()),
        }
    }

    pub fn push(&self, chunk: &str) -> Vec<u8> {
        self.splice(PAST_THE_END, 0, chunk)
    }

    pub fn delete_one(&self) -> Vec<u8> {
        self.delete_range(1, 1)
    }

    pub fn delete_range(&self, index: u32, length: u32) -> Vec<u8> {
        self.splice(index, length, "")
    }

    pub fn clear(&self) -> Vec<u8> {
        self.replace("")
    }

    pub fn replace(&self, replacement: &str) -> Vec<u8> {
        self.splice(0, PAST_THE_END, replacement)
    }

    fn splice(&self, index: u32, delete_length: u32, insertion: &str) -> Vec<u8> {
        let mut state = self.state.lock();
        let (next, update) =
            super::note::splice_text(&state, self.client_id, index, delete_length, insertion);
        *state = next;
        update
    }
}

pub fn push_varuint(out: &mut Vec<u8>, mut value: u32) {
    while value >= 0x80 {
        out.push((value as u8 & 0x7f) | 0x80);
        value >>= 7;
    }
    out.push(value as u8);
}

pub const CLIENT: u8 = 1;

/// Yjs compares each insertion with all the others, since they look concurrent.
pub fn costly_insertions(start_clock: u32, count: u32) -> Vec<u8> {
    const STRUCT_CLIENTS: u8 = 1;
    const DELETE_CLIENTS: u8 = 0;
    const CONTENT_STRING: u8 = 4;
    const HAS_RIGHT_ORIGIN: u8 = 64;
    const NAMED_ROOT: u8 = 1;
    const BASE_LENGTH: u32 = 8_000;

    let is_first = start_clock == 0;
    let mut out = vec![STRUCT_CLIENTS];
    push_varuint(&mut out, count + u32::from(is_first));
    out.push(CLIENT);
    push_varuint(
        &mut out,
        if is_first {
            0
        } else {
            BASE_LENGTH + start_clock
        },
    );
    if is_first {
        out.extend([CONTENT_STRING, NAMED_ROOT, 7]);
        out.extend(b"content");
        push_varuint(&mut out, BASE_LENGTH);
        out.extend(b"a".repeat(BASE_LENGTH as usize));
    }
    for index in start_clock..start_clock + count {
        out.extend([CONTENT_STRING | HAS_RIGHT_ORIGIN, CLIENT]);
        push_varuint(&mut out, 1 + index % (BASE_LENGTH - 1));
        out.extend([1, b'b']);
    }
    out.push(DELETE_CLIENTS);
    out
}

/// Stores an update without the checks of the endpoint, and returns its seq.
pub async fn store_update(
    pool: &sqlx::PgPool,
    document: &DocumentMetadata,
    payload: Vec<u8>,
) -> i64 {
    let status = content::append(
        pool,
        document.kind,
        document.id,
        super::api::AppendPrecondition::Merge,
        NewUpdate {
            submission_id: Uuid::new_v4(),
            author_id: document.creator_id.expect("the document has a creator"),
            format: 1,
            payload,
        },
    )
    .await
    .expect("failed to append");
    match status {
        content::AppendStatus::Accepted(appended) => appended.seq,
        content::AppendStatus::Stale { .. } => panic!("unexpected stale status"),
    }
}

pub async fn compact_now(pool: &sqlx::PgPool, document: &DocumentMetadata) -> Compacted {
    let opened = content::open(pool, document.id)
        .await
        .expect("open failed")
        .expect("document is missing");
    document.kind.compact(&opened).expect("compact failed")
}

pub async fn create_asset(pool: &sqlx::PgPool, document: &DocumentMetadata) -> Uuid {
    sqlx::query_scalar(
        "WITH new_media AS (
             INSERT INTO media (mime_type, uploader_id, filename, original_filename, hash, size)
             VALUES ('image/png', $2, 'a.png', 'a.png', 'hash', 1)
             RETURNING id
         )
         INSERT INTO assets (space_id, media_id, name)
         SELECT $1, id, 'Image' FROM new_media
         RETURNING id",
    )
    .bind(document.space_id)
    .bind(document.creator_id)
    .fetch_one(pool)
    .await
    .expect("failed to create asset")
}
