use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Proxy {
    pub name: String,
    pub url: String,
    pub region: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
pub struct BasicInfo {
    pub version: String,
}

impl BasicInfo {
    pub fn new() -> Self {
        static VERSION: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
            std::env::var("APP_VERSION").unwrap_or_else(|_| "unknown".to_string())
        });
        let version = VERSION.clone();
        BasicInfo { version }
    }
}

#[derive(Debug, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default)]
    pub media_url: Option<String>,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub app_url: Option<String>,
    #[serde(default)]
    pub site_url: Option<String>,
}

impl AppSettings {
    pub fn new(ctx: &crate::context::AppContext) -> Self {
        let media_url = ctx.config.public_media_url.clone();
        let thumbnail_url = ctx.config.public_thumbnail_url.clone();
        let app_url = ctx.config.app_url.clone();
        let site_url = ctx.config.site_url.clone();
        AppSettings {
            media_url,
            thumbnail_url,
            app_url,
            site_url,
        }
    }
}
