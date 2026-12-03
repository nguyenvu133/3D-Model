# Draco decoder (three r128) — js/vendor/draco/

File GLB nén `KHR_draco_mesh_compression` (vd `model.glb` của user) cần các file
này để import được vào studio. Tất cả đều là bản chính thức three r128
(raw.githubusercontent.com/mrdoob/three.js/r128/examples/js/libs/draco/).

## File hiện có (text, đẩy được qua connector)

- `draco_decoder.js` (754 KB) — decoder JS-only (asm.js). Đây là **mặc định**:
  chạy đúng, chậm hơn wasm, nhưng là text thuần nên đẩy được lên GitHub.
- `draco_wasm_wrapper.js` (54 KB) — wrapper cho bản wasm.

## File CÒN THIẾU (nhị phân — user upload qua web UI GitHub)

- `draco_decoder.wasm` (~282 KB) — decoder WebAssembly, nhanh hơn bản JS
  khoảng 2–3 lần. File `.wasm` là nhị phân nên KHÔNG đẩy được qua connector
  text-only. Muốn tốc độ đầy đủ thì upload file này vào đúng thư mục này
  (`js/vendor/draco/`) bằng nút "Add file → Upload files" trên github.com.
  Studio tự phát hiện file wasm khi boot (probe HEAD) và tự chuyển sang dùng
  wasm ở lần import sau — không cần sửa code.

## Khi thiếu cả wasm (mặc định)

Import Draco vẫn chạy bằng `draco_decoder.js`, chỉ chậm hơn. Import KHÔNG
bao giờ chết chỉ vì thiếu wasm.

## Ngoại lệ duy nhất: file://

Mở studio bằng file trực tiếp (`file://`) thì trình duyệt chặn fetch file
decoder → import Draco báo lỗi rõ ràng, hướng dẫn mở qua `server.bat`
(localhost) hoặc GitHub Pages. Đây là giới hạn của trình duyệt, không phải
lỗi code.
