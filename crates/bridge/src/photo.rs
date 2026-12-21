//! Telegram shows WebP attachments as files rather than inline photos, and
//! Boluo's clients compress most uploads to WebP. Still WebP images are
//! converted to JPEG (or PNG when transparent) before they are sent, when
//! they fit Telegram's photo limits; anything else stays a document.

use std::io::Cursor;

use anyhow::{Context, Result};
use image::codecs::jpeg::JpegEncoder;
use image::codecs::webp::WebPDecoder;
use image::{DynamicImage, ImageDecoder, ImageFormat};

const JPEG_QUALITY: u8 = 90;

/// Telegram's `sendPhoto` limits. Checking them before decoding also bounds the
/// memory a decode can take (at most 5000x5000 pixels).
const PHOTO_MAX_DIMENSION_SUM: u64 = 10_000;
const PHOTO_MAX_ASPECT_RATIO: u64 = 20;
const PHOTO_MAX_BYTES: usize = 10 * 1024 * 1024;

pub fn fits_photo_geometry(width: u32, height: u32) -> bool {
    let (width, height) = (u64::from(width), u64::from(height));
    let (short, long) = (width.min(height), width.max(height));
    short > 0 && width + height <= PHOTO_MAX_DIMENSION_SUM && long <= short * PHOTO_MAX_ASPECT_RATIO
}

/// A photo converted from a still WebP image, or `None` when it should stay a
/// document: animated, or outside Telegram's photo limits.
pub fn webp_as_photo(bytes: &[u8]) -> Result<Option<(Vec<u8>, &'static str)>> {
    let decoder = WebPDecoder::new(Cursor::new(bytes)).context("invalid WebP header")?;
    let (width, height) = decoder.dimensions();
    if decoder.has_animation() || !fits_photo_geometry(width, height) {
        return Ok(None);
    }
    let image = DynamicImage::from_decoder(decoder).context("failed to decode WebP")?;
    let mut out = Cursor::new(Vec::new());
    let mime = if is_opaque(&image) {
        image
            .into_rgb8()
            .write_with_encoder(JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY))
            .context("failed to encode JPEG")?;
        "image/jpeg"
    } else {
        image
            .write_to(&mut out, ImageFormat::Png)
            .context("failed to encode PNG")?;
        "image/png"
    };
    let out = out.into_inner();
    if out.len() > PHOTO_MAX_BYTES {
        return Ok(None);
    }
    Ok(Some((out, mime)))
}

/// Browsers often store an alpha channel even when every pixel is opaque.
fn is_opaque(image: &DynamicImage) -> bool {
    match image.as_rgba8() {
        Some(rgba) => rgba.pixels().all(|pixel| pixel[3] == u8::MAX),
        None => !image.color().has_alpha(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::codecs::webp::WebPEncoder;
    use image::{Rgba, RgbaImage};

    fn webp(alpha: u8) -> Vec<u8> {
        let image = RgbaImage::from_pixel(4, 3, Rgba([200, 100, 50, alpha]));
        let mut bytes = Vec::new();
        DynamicImage::ImageRgba8(image)
            .write_with_encoder(WebPEncoder::new_lossless(&mut bytes))
            .unwrap();
        bytes
    }

    fn decoded(bytes: &[u8], format: ImageFormat) -> DynamicImage {
        image::load_from_memory_with_format(bytes, format).unwrap()
    }

    #[test]
    fn opaque_webp_becomes_jpeg() {
        let (bytes, mime) = webp_as_photo(&webp(u8::MAX)).unwrap().unwrap();
        assert_eq!(mime, "image/jpeg");
        let image = decoded(&bytes, ImageFormat::Jpeg);
        assert_eq!((image.width(), image.height()), (4, 3));
    }

    #[test]
    fn transparent_webp_becomes_png_and_keeps_alpha() {
        let (bytes, mime) = webp_as_photo(&webp(128)).unwrap().unwrap();
        assert_eq!(mime, "image/png");
        let image = decoded(&bytes, ImageFormat::Png).to_rgba8();
        assert_eq!(image.get_pixel(0, 0), &Rgba([200, 100, 50, 128]));
    }

    #[test]
    fn photo_geometry_follows_telegram_limits() {
        assert!(fits_photo_geometry(2560, 1920));
        assert!(fits_photo_geometry(5000, 5000));
        assert!(fits_photo_geometry(2000, 100));
        assert!(!fits_photo_geometry(2400, 100));
        assert!(!fits_photo_geometry(5001, 5000));
        assert!(!fits_photo_geometry(16_000, 16_000));
        assert!(!fits_photo_geometry(0, 10));
    }

    #[test]
    fn webp_outside_photo_limits_stays_a_document() {
        let image = RgbaImage::from_pixel(42, 2, Rgba([1, 2, 3, u8::MAX]));
        let mut bytes = Vec::new();
        DynamicImage::ImageRgba8(image)
            .write_with_encoder(WebPEncoder::new_lossless(&mut bytes))
            .unwrap();
        assert!(webp_as_photo(&bytes).unwrap().is_none());
    }

    #[test]
    fn invalid_webp_is_an_error() {
        assert!(webp_as_photo(b"not a webp").is_err());
    }
}
