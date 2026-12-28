use std::fs;
use std::path::Path;

/// Wraps public/icons/icon-192.png in a standard PNG-encoded Windows .ico at build time
/// so no .ico binary needs to be committed to Git (privacy-scan.mjs allows PNGs only).
fn ensure_windows_ico() {
    let png_path = Path::new("../public/icons/icon-192.png");
    println!("cargo:rerun-if-changed={}", png_path.display());

    let ico_dir = Path::new("icons");
    let ico_path = ico_dir.join("icon.ico");
    if ico_path.is_file() {
        return;
    }

    let png = fs::read(png_path).expect("failed to read ../public/icons/icon-192.png");
    let size = u32::try_from(png.len()).expect("icon png exceeds u32");
    let offset: u32 = 6 + 16;

    let mut ico = Vec::with_capacity(offset as usize + png.len());
    // ICONDIR: reserved(0), type(1 = ICO), count(1)
    ico.extend_from_slice(&[0, 0, 1, 0, 1, 0]);
    // ICONDIRENTRY: 192x192, 0 colors, reserved(0), planes(1), bpp(32), bytes, offset
    ico.extend_from_slice(&[192, 192, 0, 0, 1, 0, 32, 0]);
    ico.extend_from_slice(&size.to_le_bytes());
    ico.extend_from_slice(&offset.to_le_bytes());
    ico.extend_from_slice(&png);

    fs::create_dir_all(ico_dir).expect("failed to create src-tauri/icons");
    fs::write(&ico_path, ico).expect("failed to write generated src-tauri/icons/icon.ico");
}

fn main() {
    ensure_windows_ico();
    // Naming the commands makes each one need a permission in capabilities/default.json.
    let commands = &["api_request", "update_check", "update_install", "cortex_status", "cortex_choose_cli", "cortex_request", "set_tray_status"];
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands))).expect("tauri build");
}
