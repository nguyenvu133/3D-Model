# Xác minh Export FBX <1MB (FBX-1MB-VERIFY)

Kiểm tra tối đa ngày 2026-12-02 trên 13 model thật × 4 mức target (<1MB / 700K / 500K / 300K),
bằng harness jsdom + trình duyệt thật (desktop + mobile 390px). Báo cáo đầy đủ:
`~/workspace/.shot-fbx1mb/REPORT.md` (không nằm trong repo).

## Kết quả chính

- **Không mất geometry.** Độ lệch đỉnh 0,000 mm ở mọi ô (52/52). Xương, skin, UV nguyên vẹn.
- **1MB: 13/13 đạt. 700K: 12/13. 500K: 11/13. 300K: 4/13.**
  Ô trượt trả bản nhỏ nhất kèm cảnh báo, không trả file trắng, không NULL.
- **Trình duyệt thật (nv2): file thắng 964.316 B (942 KB) ở attempt 3 — dưới 1MB.**

| Model | <1MB | 700K | 500K | 300K |
|---|---|---|---|---|
| attackrun | ✅ 1.042.876 B | ✅ 695.372 B | ✅ 504.764 B | ❌ 334.508 B |
| boss1 | ✅ 993.884 B | ✅ 654.876 B | ❌ 587.628 B | ❌ 587.276 B |
| coco | ✅ 801.388 B | ✅ 535.516 B | ✅ 409.756 B | ❌ 326.860 B |
| doanchinh1 | ✅ 823.180 B | ✅ 555.148 B | ✅ 420.444 B | ❌ 340.924 B |
| kiemhiep | ✅ 829.372 B | ✅ 545.756 B | ✅ 425.036 B | ✅ 267.260 B |
| lenhhosung | ✅ 780.396 B | ✅ 527.404 B | ✅ 400.588 B | ✅ 296.972 B |
| lenhhosungv2f | ✅ 1.006.444 B | ✅ 691.996 B | ✅ 491.708 B | ✅ 296.956 B |
| monster2 | ✅ 987.500 B | ✅ 646.940 B | ❌ 511.068 B | ❌ 446.252 B |
| nv2v9 | ✅ 1.023.212 B | ✅ 685.468 B | ✅ 502.060 B | ❌ 419.388 B |
| nv3v9 | ✅ 974.956 B | ✅ 648.732 B | ✅ 496.076 B | ❌ 466.220 B |
| thandieu | ✅ 982.060 B | ✅ 663.404 B | ✅ 488.844 B | ❌ 415.580 B |
| thieulam | ✅ 1.030.956 B | ❌ 742.140 B | ❌ 742.140 B | ❌ 742.044 B |
| xbot | ✅ 688.876 B | ✅ 469.948 B | ✅ 363.292 B | ✅ 256.956 B |

Sàn kích thước là sàn lỗi meshopt (err ≤ 0,05 m): Thiếu Lâm kẹt 742 KB,
boss1 kẹt 587 KB. Muốn xuống nữa phải nới err — đánh đổi chất lượng.

## Lỗi đã sửa (2026-12-02)

- **Tiến độ hiện 107%** → tối đa 100%, cuối 100% "Xong".
- **Hủy xong còn báo lỗi "Không ghi được file FBX."** → chỉ còn toast "Đã hủy tối ưu."
- **Overlay có thể hiện lại sau Hủy** → không hiện lại.
- **Mobile: mục "Mức tối ưu FBX" nằm dưới nếp gấp menu**, bấm nhầm nút Generate
  → mục nằm ngay sau nút "Tối ưu FBX", menu vừa màn hình.
- **Không có ETA** → overlay hiện "Đã Xs · còn ~Ys", tick mỗi giây.
- **Tên file mất dấu chấm** (`..._v9glb_opt1mb_...`) → `..._v9_opt1mb_...`.
- **Mesh 2 material → không ra file (NULL)** → ra file bình thường.
- **Texture nhúng lặp** (2 mesh chung 1 material → ảnh nhúng 2 lần) → chỉ nhúng 1 lần.
- **Trình duyệt thật kẹt trên 1MB** (nv2: 1.151.436 B): worker downscale transfer
  + đóng chính ImageBitmap gốc → attempt 2–5 mất texture → giờ transfer bản sao,
  file thắng 942 KB.
- **ETA sớm báo sai** ("còn ~0s", phóng đại ~5 phút) → chỉ ước tính khi đủ dữ liệu.
- **Toast "full-res 4096" sai số** → báo kích thước ảnh gốc thật.

## Giới hạn còn tồn tại (nói thật)

1. **File xuất có 0 clip.** Optimizer không truyền clips vào. Giữ 1 clip ngắn
   tốn ~+430 KB — quyết định giữ clip vẫn đang chờ user (hỏi 2026-11-27).
2. **Mesh nhiều material:** file ra được nhưng lặng lẽ mất material[1+]
   (writer chỉ lấy material[0]), không có cảnh báo — cần vòng riêng để sửa writer.
3. **Toast "Đã hủy tối ưu." đến chậm ~22 s** sau khi bấm Hủy (job đang chạy
   không cắt được giữa chừng). Hành vi dừng thì đúng, chỉ phản hồi chậm.
4. **Kiemhiep bị xoay Z→Y + scale 1,8 m** (hành vi Mixamo có chủ ý của writer).
5. **Footprint lệch tới 10,4 mm** ở attempt cuối; pháp tuyến lật tới 10,6% ở 300K
   (ở 1MB chỉ 0,04–2,2%).
6. Tối ưu chỉ làm trên **bản sao** của model đang load — không động file gốc,
   không động GitHub; chỉ tải về 1 file mới.

## Tính hợp lệ file

- fbx2gltf 0.9.7 strict: 59/59 exit 0. Blender 5.1.2 import: 13/13 file 1MB OK.
- FBXLoader r128 parse OK. 0 mặt suy biến, 0 đỉnh sai weight, UV trong [0,1].
