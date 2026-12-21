//! Telegram shows WebP attachments as files rather than inline photos, and
//! Boluo's clients compress most uploads to WebP. Still WebP images are
//! converted to JPEG (or PNG when transparent) before they are sent.

use std::io::Cursor;

use anyhow::{Context, Result};
use image::codecs::jpeg::JpegEncoder;
use image::codecs::webp::WebPDecoder;
use image::{DynamicImage, ImageFormat};

const JPEG_QUALITY: u8 = 90;

/// A photo converted from a still WebP image, or `None` for an animated one,
/// which stays a document.
pub fn webp_as_photo(bytes: &[u8]) -> Result<Option<(Vec<u8>, &'static str)>> {
    let decoder = WebPDecoder::new(Cursor::new(bytes)).context("invalid WebP header")?;
    if decoder.has_animation() {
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
    Ok(Some((out.into_inner(), mime)))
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
    fn invalid_webp_is_an_error() {
        assert!(webp_as_photo(b"not a webp").is_err());
    }
}
