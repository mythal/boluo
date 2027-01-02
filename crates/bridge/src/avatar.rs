use std::io::Cursor;

use anyhow::{Context, Result, bail};
use image::imageops::FilterType;
use image::{DynamicImage, ImageFormat, ImageReader, Rgba, RgbaImage};

// Telegram Bot API limits for static custom emoji stickers.
const CUSTOM_EMOJI_SIZE_PX: u32 = 100;
const MAX_CUSTOM_EMOJI_BYTES: usize = 512 * 1024;
const MAX_SOURCE_DIMENSION_PX: u32 = 8192;
const ROUNDED_SQUARE_CORNER_RADIUS_PX: f32 = 18.0;

const MAX_ANALYSIS_DIMENSION_PX: u32 = 96;
const ZOOM_SCALES: [f64; 5] = [0.46, 0.58, 0.72, 0.86, 1.0];
const AREA_EXPONENT: f64 = 0.86;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum AvatarShape {
    Circle,
    RoundedSquare,
}

impl AvatarShape {
    pub fn as_str(self) -> &'static str {
        match self {
            AvatarShape::Circle => "circle",
            AvatarShape::RoundedSquare => "rounded",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CropMode {
    FocalPortrait,
    CenterSquare,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct NormalizedSquareCrop {
    pub x: f64,
    pub y: f64,
    pub width_fraction: f64,
    pub height_fraction: f64,
}

pub fn png_content_hash(bytes: &[u8]) -> String {
    const OFFSET_BASIS: u128 = 0x6c62272e07bb014262b821756295c58d;
    const PRIME: u128 = 0x0000000001000000000000000000013b;
    let mut hash = OFFSET_BASIS;
    for &byte in bytes {
        hash ^= u128::from(byte);
        hash = hash.wrapping_mul(PRIME);
    }
    format!("{hash:032x}")
}

pub fn render_custom_emoji_png(
    bytes: &[u8],
    mime: Option<&str>,
    shape: AvatarShape,
    crop_mode: CropMode,
) -> Result<Vec<u8>> {
    let image = decode_image(bytes, mime)?;
    let cropped = crop_to_square(&image, crop_mode);
    let mut emoji = cropped
        .resize_exact(
            CUSTOM_EMOJI_SIZE_PX,
            CUSTOM_EMOJI_SIZE_PX,
            FilterType::Lanczos3,
        )
        .to_rgba8();
    apply_shape_mask(&mut emoji, shape);

    let mut out = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(emoji)
        .write_to(&mut out, ImageFormat::Png)
        .context("failed to encode custom emoji PNG")?;
    let out = out.into_inner();
    if out.len() > MAX_CUSTOM_EMOJI_BYTES {
        bail!(
            "encoded custom emoji PNG exceeds Telegram's 512 KB limit ({} bytes)",
            out.len()
        );
    }
    Ok(out)
}

fn image_reader<'a>(bytes: &'a [u8], mime: Option<&str>) -> Result<ImageReader<Cursor<&'a [u8]>>> {
    let reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .context("failed to detect avatar image format")?;
    if reader.format().is_some() {
        return Ok(reader);
    }
    match mime.and_then(format_from_mime) {
        Some(format) => Ok(ImageReader::with_format(Cursor::new(bytes), format)),
        None => Ok(reader),
    }
}

fn decode_image(bytes: &[u8], mime: Option<&str>) -> Result<DynamicImage> {
    let (width, height) = image_reader(bytes, mime)?
        .into_dimensions()
        .context("failed to read avatar image dimensions")?;
    if width == 0
        || height == 0
        || width > MAX_SOURCE_DIMENSION_PX
        || height > MAX_SOURCE_DIMENSION_PX
    {
        bail!("avatar image dimensions {width}x{height} are outside supported bounds");
    }

    image_reader(bytes, mime)?
        .decode()
        .context("failed to decode avatar image")
}

fn format_from_mime(mime: &str) -> Option<ImageFormat> {
    match mime.split(';').next()?.trim() {
        "image/png" => Some(ImageFormat::Png),
        "image/jpeg" | "image/jpg" => Some(ImageFormat::Jpeg),
        "image/webp" => Some(ImageFormat::WebP),
        _ => None,
    }
}

fn crop_to_square(image: &DynamicImage, crop_mode: CropMode) -> DynamicImage {
    let (width, height) = (image.width(), image.height());
    if crop_mode == CropMode::CenterSquare {
        if width == height {
            return image.clone();
        }
        let side = width.min(height);
        let x = (width - side) / 2;
        let y = (height - side) / 2;
        return image.crop_imm(x, y, side, side);
    }

    let scale = (MAX_ANALYSIS_DIMENSION_PX as f64 / width.max(height) as f64).min(1.0);
    let analysis_w = ((width as f64 * scale).round() as u32).max(16).min(width);
    let analysis_h = ((height as f64 * scale).round() as u32).max(16).min(height);
    let small = image
        .resize_exact(analysis_w, analysis_h, FilterType::Triangle)
        .to_rgba8();
    let crop = analyze_portrait_rgba(small.as_raw(), analysis_w as usize, analysis_h as usize);

    let min_side = width.min(height);
    let side = ((crop.width_fraction * width as f64).round() as u32).clamp(1, min_side);
    let x = ((crop.x * width as f64).round() as u32).min(width - side);
    let y = ((crop.y * height as f64).round() as u32).min(height - side);
    image.crop_imm(x, y, side, side)
}

fn apply_shape_mask(image: &mut RgbaImage, shape: AvatarShape) {
    let size = image.width() as f32;
    let half = size * 0.5;
    for (x, y, pixel) in image.enumerate_pixels_mut() {
        let px = x as f32 + 0.5 - half;
        let py = y as f32 + 0.5 - half;
        let dist = match shape {
            AvatarShape::Circle => px.hypot(py) - half,
            AvatarShape::RoundedSquare => {
                let inner = half - ROUNDED_SQUARE_CORNER_RADIUS_PX;
                let qx = px.abs() - inner;
                let qy = py.abs() - inner;
                qx.max(0.0).hypot(qy.max(0.0)) + qx.max(qy).min(0.0)
                    - ROUNDED_SQUARE_CORNER_RADIUS_PX
            }
        };
        let coverage = (0.5 - dist).clamp(0.0, 1.0);
        let alpha = ((pixel[3] as f32) * coverage).round() as u8;
        if alpha == 0 {
            *pixel = Rgba([0, 0, 0, 0]);
        } else {
            pixel[3] = alpha;
        }
    }
}

// Ported from `packages/utils/src/portrait-focal-crop.ts`.
pub fn analyze_portrait_rgba(data: &[u8], w: usize, h: usize) -> NormalizedSquareCrop {
    let total_pixels = w * h;
    let mut luma = vec![0.0f32; total_pixels];
    let mut alpha = vec![0.0f32; total_pixels];
    let mut transparent_count = 0usize;
    let mut min_opaque_x = w;
    let mut max_opaque_x = 0usize;
    let mut min_opaque_y = h;
    let mut max_opaque_y = 0usize;

    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let p = i * 4;
            let a = data[p + 3] as f32 / 255.0;
            alpha[i] = a;
            if a < 0.8 {
                transparent_count += 1;
            } else {
                min_opaque_x = min_opaque_x.min(x);
                max_opaque_x = max_opaque_x.max(x);
                min_opaque_y = min_opaque_y.min(y);
                max_opaque_y = max_opaque_y.max(y);
            }
            luma[i] =
                (0.299 * data[p] as f32 + 0.587 * data[p + 1] as f32 + 0.114 * data[p + 2] as f32)
                    / 255.0;
        }
    }

    let has_transparency = (transparent_count as f64) > (total_pixels as f64) * 0.06
        && max_opaque_x > min_opaque_x
        && max_opaque_y > min_opaque_y;

    let subject_top_y = if has_transparency {
        min_opaque_y as f64 / h as f64
    } else {
        0.0
    };
    let subject_height = if has_transparency {
        ((max_opaque_y - min_opaque_y) as f64 / h as f64).max(0.15)
    } else {
        1.0
    };
    let subject_center_x = if has_transparency {
        (min_opaque_x + max_opaque_x) as f64 / (2.0 * w as f64)
    } else {
        0.5
    };
    let target_y = subject_top_y + subject_height * 0.24;

    let mut importance = vec![0.0f32; total_pixels];
    for y in 1..h.saturating_sub(1) {
        let ny = y as f64 / h as f64;
        let dy = (ny - target_y) / (subject_height * 0.34).max(0.22);
        let vertical_prior = (-0.5 * dy * dy).exp();
        let lower_penalty = if ny > subject_top_y + subject_height * 0.62 {
            0.55
        } else {
            1.0
        };

        for x in 1..w.saturating_sub(1) {
            let i = y * w + x;
            let a = alpha[i] as f64;
            if a < 0.2 {
                continue;
            }

            let p = i * 4;
            let r = data[p];
            let g = data[p + 1];
            let b = data[p + 2];

            let tl = luma[(y - 1) * w + (x - 1)] as f64;
            let tc = luma[(y - 1) * w + x] as f64;
            let tr = luma[(y - 1) * w + (x + 1)] as f64;
            let ml = luma[y * w + (x - 1)] as f64;
            let mr = luma[y * w + (x + 1)] as f64;
            let bl = luma[(y + 1) * w + (x - 1)] as f64;
            let bc = luma[(y + 1) * w + x] as f64;
            let br = luma[(y + 1) * w + (x + 1)] as f64;

            let gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
            let gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
            let edge = ((gx * gx + gy * gy).sqrt() * 0.65).clamp(0.0, 1.0);

            let sat = get_saturation(r, g, b);
            let skin = get_skin_score(r, g, b);

            let nx = x as f64 / w as f64;
            let dx = (nx - subject_center_x) / 0.36;
            let horizontal_prior = 0.65 + 0.35 * (-0.5 * dx * dx).exp();

            let edge_margin = nx.min(1.0 - nx).min(ny).min(1.0 - ny);
            let border_weight = if edge_margin < 0.04 { 0.45 } else { 1.0 };

            let detail_score = edge * 0.62 + sat * 0.16 + skin * 0.22;
            let prior_weight = (0.35 + 0.65 * vertical_prior) * horizontal_prior * lower_penalty;
            importance[i] =
                (a * (detail_score + 0.08 * vertical_prior) * prior_weight * border_weight) as f32;
        }
    }

    let integral = build_integral_image(&importance, w, h);
    let stride = w + 1;
    let min_side = w.min(h);
    let step = (min_side / 32).max(1);

    let mut best_score = -1.0f64;
    let mut best_x = 0usize;
    let mut best_y = 0usize;
    let mut best_size = min_side;

    for scale_factor in ZOOM_SCALES {
        let size =
            ((min_side as f64 * scale_factor).round() as usize).clamp(4.min(min_side), min_side);
        let max_x = w - size;
        let max_y = h - size;
        let area_norm = ((size * size) as f64).powf(AREA_EXPONENT);
        let scale_prior = 0.92 + 0.08 * scale_factor;

        let mut y = 0;
        while y <= max_y {
            let mut x = 0;
            while x <= max_x {
                let sum = rect_sum(&integral, stride, x, y, size);
                let center_y = (y as f64 + size as f64 * 0.5) / h as f64;
                let center_dy = (center_y - target_y) / (subject_height * 0.45).max(0.25);
                let window_prior = 0.78 + 0.22 * (-0.5 * center_dy * center_dy).exp();
                let score = (sum / area_norm) * scale_prior * window_prior;
                if score > best_score {
                    best_score = score;
                    best_x = x;
                    best_y = y;
                    best_size = size;
                }
                x += step;
            }
            y += step;
        }
    }

    NormalizedSquareCrop {
        x: best_x as f64 / w as f64,
        y: best_y as f64 / h as f64,
        width_fraction: best_size as f64 / w as f64,
        height_fraction: best_size as f64 / h as f64,
    }
}

fn get_skin_score(r: u8, g: u8, b: u8) -> f64 {
    let max = r.max(g).max(b);
    if max < 40 {
        return 0.0;
    }
    let r = r as f64;
    let g = g as f64;
    let b = b as f64;
    if r <= g || g <= b * 0.85 {
        return 0.0;
    }
    let dr = r / 255.0 - 0.78;
    let dg = g / 255.0 - 0.6;
    let db = b / 255.0 - 0.5;
    let dist = (dr * dr + dg * dg + db * db).sqrt();
    (1.0 - dist / 0.45).clamp(0.0, 1.0)
}

fn get_saturation(r: u8, g: u8, b: u8) -> f64 {
    let max = r.max(g).max(b) as f64;
    let min = r.min(g).min(b) as f64;
    if max == 0.0 {
        return 0.0;
    }
    (max - min) / max
}

fn build_integral_image(grid: &[f32], width: usize, height: usize) -> Vec<f64> {
    let stride = width + 1;
    let mut integral = vec![0.0f64; stride * (height + 1)];
    for y in 0..height {
        let mut row_sum = 0.0f64;
        let src_row = y * width;
        let dst_row = (y + 1) * stride;
        let prev_row = y * stride;
        for x in 0..width {
            row_sum += grid[src_row + x] as f64;
            integral[dst_row + x + 1] = integral[prev_row + x + 1] + row_sum;
        }
    }
    integral
}

fn rect_sum(integral: &[f64], stride: usize, x: usize, y: usize, size: usize) -> f64 {
    let x2 = x + size;
    let y2 = y + size;
    integral[y2 * stride + x2] - integral[y * stride + x2] - integral[y2 * stride + x]
        + integral[y * stride + x]
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIDTH: usize = 60;
    const HEIGHT: usize = 80;
    const TRANSPARENT: [u8; 4] = [0, 0, 0, 0];

    struct Rect {
        left: usize,
        top: usize,
        right: usize,
        bottom: usize,
    }

    fn make_canvas(background: [u8; 4]) -> Vec<u8> {
        let mut data = vec![0u8; WIDTH * HEIGHT * 4];
        for px in data.as_chunks_mut::<4>().0 {
            *px = background;
        }
        data
    }

    fn paint_rect(data: &mut [u8], rect: &Rect, color_at: impl Fn(usize, usize) -> [u8; 4]) {
        for y in rect.top..rect.bottom {
            for x in rect.left..rect.right {
                let p = (y * WIDTH + x) * 4;
                data[p..p + 4].copy_from_slice(&color_at(x, y));
            }
        }
    }

    fn checkerboard(a: [u8; 4], b: [u8; 4]) -> impl Fn(usize, usize) -> [u8; 4] {
        move |x, y| if (x + y).is_multiple_of(2) { a } else { b }
    }

    fn assert_crop_center_inside(crop: NormalizedSquareCrop, rect: &Rect) {
        let x = (crop.x + crop.width_fraction / 2.0) * WIDTH as f64;
        let y = (crop.y + crop.height_fraction / 2.0) * HEIGHT as f64;
        assert!(
            x >= rect.left as f64
                && x <= rect.right as f64
                && y >= rect.top as f64
                && y <= rect.bottom as f64,
            "expected crop center ({x}, {y}) inside ({}, {})..({}, {})",
            rect.left,
            rect.top,
            rect.right,
            rect.bottom,
        );
    }

    #[test]
    fn centers_on_detailed_face_rather_than_clothing_below() {
        let face = Rect {
            left: 28,
            top: 10,
            right: 44,
            bottom: 26,
        };
        let hem = Rect {
            left: 20,
            top: 58,
            right: 36,
            bottom: 74,
        };
        let mut data = make_canvas([30, 35, 45, 255]);
        paint_rect(
            &mut data,
            &face,
            checkerboard([235, 195, 170, 255], [40, 25, 20, 255]),
        );
        paint_rect(
            &mut data,
            &hem,
            checkerboard([120, 120, 150, 255], [50, 50, 70, 255]),
        );

        assert_crop_center_inside(analyze_portrait_rgba(&data, WIDTH, HEIGHT), &face);
    }

    #[test]
    fn looks_for_face_at_top_of_opaque_subject_not_canvas() {
        let subject = Rect {
            left: 18,
            top: 36,
            right: 42,
            bottom: 78,
        };
        let head = Rect {
            left: 24,
            top: 38,
            right: 36,
            bottom: 50,
        };
        let mut data = make_canvas(TRANSPARENT);
        paint_rect(&mut data, &subject, |_, _| [70, 80, 110, 255]);
        paint_rect(
            &mut data,
            &head,
            checkerboard([235, 195, 170, 255], [40, 25, 20, 255]),
        );

        assert_crop_center_inside(analyze_portrait_rgba(&data, WIDTH, HEIGHT), &head);
    }

    #[test]
    fn renders_100x100_circle_and_rounded_square_custom_emojis() {
        let src = RgbaImage::from_pixel(240, 180, Rgba([200, 120, 80, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(src)
            .write_to(&mut png_bytes, ImageFormat::Png)
            .unwrap();
        let png_bytes = png_bytes.into_inner();
        let outside_circle_inside_rounded_corner = (10, 10);

        let circle_png = render_custom_emoji_png(
            &png_bytes,
            Some("image/png"),
            AvatarShape::Circle,
            CropMode::FocalPortrait,
        )
        .unwrap();
        let circle = image::load_from_memory_with_format(&circle_png, ImageFormat::Png)
            .unwrap()
            .to_rgba8();
        assert_eq!(
            circle.dimensions(),
            (CUSTOM_EMOJI_SIZE_PX, CUSTOM_EMOJI_SIZE_PX)
        );
        assert_eq!(circle.get_pixel(0, 0)[3], 0);
        assert_eq!(
            circle.get_pixel(
                outside_circle_inside_rounded_corner.0,
                outside_circle_inside_rounded_corner.1
            )[3],
            0
        );
        assert_eq!(circle.get_pixel(50, 50)[3], 255);

        let rounded_png = render_custom_emoji_png(
            &png_bytes,
            Some("image/png"),
            AvatarShape::RoundedSquare,
            CropMode::CenterSquare,
        )
        .unwrap();
        let rounded = image::load_from_memory_with_format(&rounded_png, ImageFormat::Png)
            .unwrap()
            .to_rgba8();
        assert_eq!(
            rounded.dimensions(),
            (CUSTOM_EMOJI_SIZE_PX, CUSTOM_EMOJI_SIZE_PX)
        );
        assert_eq!(rounded.get_pixel(0, 0)[3], 0);
        assert_eq!(
            rounded.get_pixel(
                outside_circle_inside_rounded_corner.0,
                outside_circle_inside_rounded_corner.1
            )[3],
            255
        );
        assert_eq!(rounded.get_pixel(50, 50)[3], 255);
    }

    #[test]
    fn shape_mask_preserves_existing_transparency() {
        let mut src = RgbaImage::from_pixel(100, 100, Rgba([200, 120, 80, 0]));
        src.put_pixel(50, 50, Rgba([200, 120, 80, 128]));
        let mut png_bytes = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(src)
            .write_to(&mut png_bytes, ImageFormat::Png)
            .unwrap();

        let rendered = render_custom_emoji_png(
            &png_bytes.into_inner(),
            Some("image/png"),
            AvatarShape::Circle,
            CropMode::CenterSquare,
        )
        .unwrap();
        let emoji = image::load_from_memory_with_format(&rendered, ImageFormat::Png)
            .unwrap()
            .to_rgba8();
        assert_eq!(emoji.get_pixel(40, 40)[3], 0);
        assert_eq!(emoji.get_pixel(50, 50)[3], 128);
    }

    #[test]
    fn sniffs_magic_bytes_even_when_mime_header_is_wrong() {
        let src = RgbaImage::from_pixel(64, 64, Rgba([100, 150, 200, 255]));
        let mut png_bytes = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(src)
            .write_to(&mut png_bytes, ImageFormat::Png)
            .unwrap();

        let rendered = render_custom_emoji_png(
            &png_bytes.into_inner(),
            Some("image/jpeg"),
            AvatarShape::RoundedSquare,
            CropMode::CenterSquare,
        )
        .unwrap();
        let emoji = image::load_from_memory_with_format(&rendered, ImageFormat::Png)
            .unwrap()
            .to_rgba8();
        assert_eq!(
            emoji.dimensions(),
            (CUSTOM_EMOJI_SIZE_PX, CUSTOM_EMOJI_SIZE_PX)
        );
    }
}
