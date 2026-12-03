# Import GLB nén Draco

## Vấn đề

Một số file `.glb` (xuất từ Tripo, Blender, gltfpack…) dùng nén **Draco**
(`KHR_draco_mesh_compression`) để giảm dung lượng. Trước đây studio báo lỗi khi import
những file này:

> `THREE.GLTFLoader: No DRACOLoader instance provided.`

Nguyên nhân: studio dùng three r128, `GLTFLoader` hỗ trợ Draco qua `setDRACOLoader()`
nhưng không chỗ nào gọi nó, và repo không có file decoder nào. **File không hỏng** —
chỉ thiếu decoder.

## Cách sửa (từ 2026-12-03, chưa đẩy — xem ghi chú cuối)

### Decoder chính thức three r128

- `js/vendor/DRACOLoader.js` — loader Draco chính thức của three r128.
- `js/vendor/draco/draco_decoder.js` — decoder **JS thuần** (754 KB, file text).
- `js/vendor/draco/draco_wasm_wrapper.js` — wrapper cho bản wasm (54 KB, file text).
- `js/vendor/draco/draco_decoder.wasm` — **không có trong repo** (file binary, xem bên dưới).

Mọi đường load GLB trong studio đều đi qua helper dùng chung
`PixiStudio.Utils.createGLTFLoader()` (`js/core/utils.js`): đường import model chính
(`js/models/model-manager.js`), trích texture (`js/exporter/save-manager.js`),
verify export GLB (`js/exporter/anim-glb-export.js`), creature rigs, Mesh2Motion
(`js/m2m/m2m-engine.js`, `js/animation/m2m-motion.js`), Coco (`js/characters/coco.js`).

### JS-only mặc định, wasm tự động khi có

Mặc định studio dùng decoder JS — import chạy được ngay, không cần thêm file nào.
Khi mở studio, `U.probeDracoWasm()` kiểm tra xem `draco_decoder.wasm` và
`draco_wasm_wrapper.js` có tồn tại không; nếu có đủ cả 2 thì tự động chuyển sang wasm.

Đo thực tế trên file `model.glb` (616.748 đỉnh / 1.000.000 tam giác):

| Chế độ | Thời gian import (VM test) |
|---|---|
| JS-only | ~73–175 s (VM quá tải, SwiftShader) |
| wasm | ~39 s — nhanh hơn ~4,5× |

Trên PC thật cả 2 đều nhanh hơn nhiều, nhưng wasm vẫn nhanh hơn rõ rệt với model lớn.

### Muốn decode nhanh hơn: upload `draco_decoder.wasm` (tuỳ chọn)

1. Tải file `draco_decoder.wasm` (281.481 B) từ three r128:
   `https://raw.githubusercontent.com/mrdoob/three.js/r128/examples/js/libs/draco/draco_decoder.wasm`
2. Trên GitHub, vào repo → thư mục `js/vendor/draco/` → **Add file → Upload files**,
   chọn file `.wasm` rồi commit.
3. Mở lại studio — không cần sửa code, studio tự phát hiện và dùng wasm.

Không upload cũng không sao: mọi thứ vẫn chạy bằng JS, chỉ chậm hơn.

## Giới hạn

- **Mở bằng `file://` (nhấn đúp file HTML) sẽ lỗi** — trình duyệt chặn fetch decoder.
  Dùng `server.bat` hoặc GitHub Pages. Thông báo lỗi trong app nói rõ điều này.
- **Meshopt chưa hỗ trợ đầy đủ.** GLB nén meshopt thật là việc riêng, chưa làm trong vòng này.
- **MapEditor chưa nối Draco** (`js/mapeditor/editor/AssetManager.js`) — app riêng, vòng sau.
- Verify export GLB ở chế độ **strict** cố ý không gắn decoder (giữ chuẩn "strict như
  Meshy/Tripo"); chế độ thường đã dùng helper có Draco.
- `js/vendor/GLTFLoader.js` có 1 patch nhỏ (đánh dấu `PATCH 2026-12-03`): trước đây
  decode Draco lỗi thì promise treo mãi không báo lỗi; nay lỗi lan ra đúng chỗ.
  **Phải áp lại patch này nếu nâng cấp three.**

## Kiểm chứng

- Harness jsdom: **28 PASS / 0 FAIL** — parse đúng file `model.glb` của user:
  616.748 đỉnh / 1.000.000 tam giác, có index + NORMAL + TEXCOORD_0,
  bbox [1,5987, 1,9011, 0,6881]; file Draco hỏng → báo lỗi rõ ràng thay vì treo.
- Trình duyệt thật (headless-shell, local server): **22 PASS / 0 FAIL** — import qua nút
  Import thật, model hiện trong viewport, Inspector ghi đúng 1.000.000 Faces /
  616.748 Vertices; hồi quy `kiem hiep.glb` (không Draco) vẫn import được
  (991.839 đỉnh / 1.897.430 tam giác); 0 pageerror.
- Báo cáo đầy đủ: `~/workspace/.shot-draco/REPORT.md` (trên máy test, không đẩy GitHub).
