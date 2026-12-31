mod access;
mod api;
mod computation;
mod content;
mod content_handlers;
pub(crate) mod handlers;
mod kind;
pub(crate) mod models;
mod note;
pub(crate) mod snapshots;
#[cfg(test)]
pub(crate) mod test_support;

pub use handlers::router;
pub use models::DocumentMetadata;
