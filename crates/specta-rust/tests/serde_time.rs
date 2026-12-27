use specta::{Type, Types};
use specta_rust::Rust;

#[allow(dead_code)]
#[derive(Type, serde::Serialize)]
struct Times {
    #[specta(type = time::OffsetDateTime)]
    #[serde(with = "time::serde::rfc3339")]
    joined: time::OffsetDateTime,
    ordinary: String,
}

struct Identity;

impl specta::Format for Identity {
    fn map_types(&self, types: &Types) -> Result<std::borrow::Cow<'_, Types>, specta::FormatError> {
        Ok(std::borrow::Cow::Owned(types.clone()))
    }

    fn map_type(
        &self,
        _types: &Types,
        ty: &specta::datatype::DataType,
    ) -> Result<std::borrow::Cow<'_, specta::datatype::DataType>, specta::FormatError> {
        Ok(std::borrow::Cow::Owned(ty.clone()))
    }
}

#[test]
fn restores_configured_serde_module_for_overridden_time_fields() {
    let types = Types::default().register::<Times>();
    let source = Rust::default()
        .inline_as("time::OffsetDateTime", "::time::OffsetDateTime")
        .field_serde_with("time::OffsetDateTime", "time::serde::rfc3339")
        .export(&types, Identity)
        .unwrap();

    assert!(
        source.contains(
            "#[serde(with = \"time::serde::rfc3339\")]\n    pub joined: ::time::OffsetDateTime,"
        ),
        "{source}"
    );
    assert_eq!(source.matches("#[serde(with =").count(), 1);
}

#[allow(dead_code)]
#[derive(Type)]
enum WireLifetime {
    Transient,
    Volatile,
    Persistent,
}

#[test]
fn applies_configured_enum_default_variant() {
    let types = Types::default().register::<WireLifetime>();
    let source = Rust::default()
        .enum_default("serde_time::WireLifetime", "Persistent")
        .export(&types, Identity)
        .unwrap();

    assert!(source.contains("#[default]\n    Persistent,"), "{source}");
    assert!(!source.contains("#[default]\n    Transient,"), "{source}");
}
