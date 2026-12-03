# Giảm Retopology kiểu Tripo — nút "Giảm Retopology"

Ngày: 2026-12-03 (cập nhật vòng 2 sau kiểm chứng jsdom + trình duyệt thật
cùng ngày). Module: `js/mesh/retopology.js` (namespace
`PixiStudio.Retopology`, **2.016 dòng** — vòng 1: 1.259 dòng). Nút topbar `#btn-retopology` cạnh nút
"Tối ưu FBX", kèm ô `#retopo-target-quads` (số quad mục tiêu,
500–50.000, **để trống → tự gợi ý ~1/2 số face**, vd file Tripo
gợi ý 9.500 quads) và `#retopo-surface-type` (Hữu cơ /
Bề mặt cứng). **Chưa đẩy GitHub.**

## 1. Tripo Retopology làm gì thật

Nguồn: https://www.tripo3d.ai/product-doc/module-post-processing/retopo,
https://developers.tripo3d.ai/en/docs/mesh-decimate,
https://docs.comfy.org/built-in-nodes/TripoRetopologyNode
(nghiên cứu đầy đủ: `~/workspace/.shot-retopo/research/TRIPO-RETOPOLOGY-RESEARCH.md`).

- **Retopo module (Studio, server-side):** high-poly → low-poly, chọn
  **Quad hoặc Triangle** (mặc định Triangle), target polycount
  **500–50.000**, 10–30 s. Quad cho nhân vật/animation, Triangle cho
  prop tĩnh.
- **Mất UV/texture gốc** — "Retopo changes the mesh, which invalidates
  UV mapping. Re-apply textures with Texture after Retopo."
- **Xuất FBX mới giữ quad** (GLB/OBJ triangulate lại khi xuất).
- Chỉ làm trên high-poly; Smart Mesh / P Series không retopo được;
  chi tiết mỏng dễ mất nếu polycount thấp.
- **Quy trình chuẩn: retopo TRƯỚC, Auto Rigging SAU** — Tripo
  **không giữ rig/skin cũ**, rig làm lại sau.
- **API `mesh-decimate`:** v3.0 mới nhất (unwrap UV trong cùng task
  qua `smart_uv`, quad 40 credits vs triangle 35), v2.0 (smart retopo
  + `bake` texture), v1.0 chỉ là basic decimation. Giới hạn API:
  triangle 500–20.000, **quad 500–10.000**; input ≤150 MB; quad → FBX.
- **Smart Mesh P2.0** là đường khác: sinh ra đã native quad-dominant,
  không cần retopo.

Mốc đo thật (Blender 5.1.2) trên 2 file Tripo mẫu:
`tripo_convert` + `tripo_rigging` là **cùng 1 mesh** — 9.600 verts /
10.109 faces = **9.059 quads (89,6%) + 1.050 tris (10,4%), 0 ngon**,
1 material, 1 UV layer. Đây là "chữ ký" topology của Tripo.

## 2. Quy tắc học được từ 2 file mẫu

Phân tích đầy đủ: `~/workspace/.shot-retopo/analysis/ANALYSIS.md`.

1. Mật độ theo vùng (verts/100 cm²): cổ/vai/ngực **113** · thân giữa
   **103** · tay **76** · đầu **55** · chân/áo **40** (tỉ lệ 2,8×).
   Đầu KHÔNG phải vùng dày nhất — đừng dồn mật độ lên mặt.
2. Bảo vệ vùng khớp bằng 2–3 vòng quad kín, không gộp qua đường gập
   (vai 0,59 · khuỷu 0,53 · cổ tay 0,54 · hông 0,31 · gối 0,13 ·
   cổ chân 0,05 · cổ 0,62 m).
3. Cho phép tris tới ~10–12% ở chỗ cong/giao nhau (79% tris Tripo
   đứng lẻ, nhỏ); chỉ cấm tris phẳng + to (>1 cm² và góc <10° —
   Tripo chỉ có 17 cái). Đừng ép 100% quad.
4. Không gộp quad qua UV seam (40,7% cạnh Tripo là seam) — mặc định
   re-unwrap sau retopo; chuẩn kiểm tra: stretch 0,9–1,1,
   overlap ≈ 0.
5. Edge flow đẳng hướng, dẫn theo curvature, cạnh p50 ~1 cm /
   p90 ~2 cm (nhân vật 1 m, scale theo chiều cao); cho phép
   valence 5 (~10%) và 3 (~3%), cấm valence ≥8 và valence 2.
6. Cổng kiểm chất lượng lấy ngưỡng Tripo: 0 loose/degenerate/
   zero-length; non-manifold ≤2; boundary ≤~0,3% và chỉ lỗ nhỏ đã
   biết; non-planar >2 mm ≤13%; aspect >3 ≤15%.
7. Chuyển weight theo vùng influence: giữ trần 4 xương/đỉnh; vùng
   influence cao (thân giữa, ngực/vai) lấy mẫu dày hơn; bỏ qua
   13 xương không có vertex group.
8. Chuẩn hóa về mét + hướng chuẩn trước khi đo (2 file cùng mesh
   nhưng khác đơn vị/hướng); cảnh báo khi target quad quá thưa —
   Tripo dùng ~6.500 quads/m², target ~1.000 là quá thưa, sẽ mất
   chi tiết tay/ngón.

## 3. Nút này làm gì (pipeline trong trình duyệt)

QuadriFlow / Instant Meshes **không chạy native trong trình duyệt**
(không có bản WASM chính thức), nên pipeline là xấp xỉ 2 giai đoạn
(vòng 2 bổ sung seed quad gốc + collapse giữ quad — xem §3b):

1. **Clone** model đang load (`SaveManager.cloneModelForExport` —
   giữ skeleton/skin). Không bao giờ sửa geometry trong scene ở
   bước này.
2. **Weld → meshopt simplify** về `targetTris = 2 × targetQuads`
   (`ArpDecimate.decimateGeometry`: bảo vệ vùng khớp, sai số leo
   thang ×1/×2/×4). Meshopt chỉ đổi index nên attribute theo đỉnh
   (UV/normal/skin) giữ nguyên giá trị.
3. **Gộp triangle→quad** (greedy, phẳng nhất gộp trước): cặp tam
   giác chung cạnh thành quad khi góc dihedral nhỏ (Hữu cơ ≤30°,
   Cứng ≤12°), quad lồi (**kiểm bằng 2 đường chéo cắt nhau** — phép
   thử góc liên tiếp cũ loại nhầm ~1.850 quad hợp lệ trên file
   Tripo vì quad hơi cong), tỉ lệ cạnh ≤4, valence quad ≤6, không
   gộp qua tam giác vùng khớp đã bảo vệ. Weld key gồm đủ attribute
   (position+normal+UV+skin) nên quad gộp **không bao giờ vượt UV
   seam hay cạnh sắc** — seam đã tách đỉnh từ bước weld.
   Khi không cần giảm (tris đã ≤ target), bước decimate vẫn **weld**
   để merge tìm được cạnh chung (geometry FBXLoader là triangle
   soup không index — không weld thì 0 quad gộp được).
4. **Đo thật:** tỉ lệ quad, độ lệch bề mặt (mm, lấy mẫu có seed
   cố định nên đo lại ra cùng số), UV còn nguyên không, skin weights
   + số xương còn đủ không. **Đơn vị độ dài:** độ lệch và sai số
   decimate tính theo đơn vị **geometry local** (file cm → 10 mm/đv,
   file mét → 1.000 mm/đv, đoán bằng chiều cao bbox local >10);
   bán kính vùng khớp tính theo **world** (studio normalize model
   về 2,0 m bằng scale ở root — dùng nhầm chiều cao world cho
   geometry sẽ sai ~100×, đã bắt được ở kiểm trình duyệt thật:
   lệch báo 534 mm thay vì 5,3 mm).
5. **Kết quả là bản clone:** báo cáo trước/sau trong modal, nút
   "Áp dụng vào scene" (đổi geometry, giữ backup 1 cấp để "Khôi
   phục bản gốc") hoặc "Tải GLB".

### 3b. Vòng 2 — seed quad gốc FBX + V1b + collapse giữ quad

- **Seed quad gốc (đường 1):** lúc import FBX, `attachFBXPolygons`
  (gọi có guard ở `js/assets/fbx-import.js` và
  `js/models/model-manager.js`, ngay sau `FBXLoader().parse`) stash
  `polygonSizes` + version FBX vào `geometry.userData` (parser đọc
  header 64-bit nên FBX ≥7500 cũng được — đã kiểm file 7500 thật).
  Lúc retopo, các cặp tam giác fan của quad gốc còn sống sót sau
  decimate được **seed trước lượt greedy** (đường chéo gốc a–c,
  dihedral ≤45° mặc định, chỉnh qua `seedMaxAngleDeg`). Seed không
  cạnh tranh tam giác với greedy vì mỗi polygon chỉ cho 1 cặp.
  Modal báo `seed X/Y` (X = seed thành công, Y = tổng quad gốc).
  GLB không có polygon gốc → fallback đường gộp cũ.
- **V1b (đường 2+3):** chấm ứng viên gộp = `dot + 1,0×(r−1)` với
  `r` = độ dài cạnh chung / trung bình 4 cạnh ngoài (ưu tiên cạnh
  chung dài — đường chéo quad gốc dài hơn cạnh giữa 2 quad).
  Mặc định `mergeScore: 'dot'` = hành vi vòng 1; pipeline vòng 2
  dùng `'v1b'`.
- **Pipeline vòng 2 mỗi mesh:** meshopt tới `T_mid = 1,2× targetTris`
  → gộp giữa V1b (ngưỡng theo loại bề mặt + seed) → **collapse chỉ
  cạnh của tris chưa gộp** (cap 2,5× cạnh trung vị + cổng pháp tuyến
  60°; mỗi collapse −2 tris, 0 quad mất) → gộp cuối V1b 45°/aspect 6.
  Lượt **finish chỉ chạy khi tris còn > 1,10× target**, cap 3× trung
  vị — đo thật cho thấy finish 6× tăng lệch max 6,15 → 13,29 mm mà
  tỉ lệ quad gần như không tăng (xem REPORT vòng 2).
- **Bug `jointTri` đã sửa:** vòng 1 tính "tam giác vùng khớp" trên
  geometry gốc rồi dùng chỉ số đó sau decimate (lệch chỉ số) — vòng 2
  tính lại `jointMasks` trên geometry hiện tại sau MỖI lần decimate /
  collapse. Seed vẫn dùng `jointTri` gốc (đúng vì weld giữ thứ tự
  tam giác).
- **Bug wrapper meshopt đã sửa** (`js/vendor/meshopt_simplifier.js:142`,
  đúng 1 dòng): `vertex_positions.length` làm `vertex_count` (gấp 3×,
  không chia stride) → WASM đọc heap cũ, decimate sau lần đầu trong
  1 phiên có thể sai. Vá `length / stride` (khớp binding upstream
  meshoptimizer 0.25) thì decimate cùng input cho output giống hệt
  nhau. Wrapper này dùng chung cho cả nút Tối ưu FBX <1MB — đã hồi
  quy: optimizer vendored cho file **byte-identical** với bản
  stub npm (998.540 B, attempt 1, 46.917 → 15.989 tris).
- **Bug export đã sửa trong lúc kiểm trình duyệt:** `attachFBXPolygons`
  ban đầu chỉ có trong `Retopology._test`, hook import gọi
  `R.attachFBXPolygons` nên undefined → seed im lặng mất (trình duyệt
  ra 63,8% thay vì 65,0%). Đã expose public
  `Retopology.attachFBXPolygons`; harness có check hồi quy cho việc này.

Loading bar có %, bước, ETA, nút Hủy (`WorkerBridge.runWithProgress`,
như nút Tối ưu FBX). Hủy giữa chừng thì bỏ bản clone, scene không đổi.

## 4. Cách dùng

1. Load model vào scene (FBX/GLB đều được, rigged hay mesh-only đều được).
2. Nhập số quad mục tiêu (để trống → tự gợi ý ~1/2 số face, kẹp
   500–25.000), chọn loại bề mặt.
3. Bấm **Giảm Retopology** → chờ loading bar chạy xong → đọc bảng
   báo cáo.
4. Ưng thì bấm **Áp dụng vào scene** (đổi geometry trong scene;
   không ưng bấm **Khôi phục bản gốc**), hoặc **Tải GLB** để lấy file.

## 5. Giới hạn — nói thật

- **Tỉ lệ quad phụ thuộc mật độ target** (đo thật vòng 2, xem §6):
  target ≈ số face gốc → 83,3% quad; target = 1/2 số face → **65,0%**
  (vòng 1: 42,2%); file rigged thấp hơn mesh-only cùng target
  (56,5% vs 65,0% ở 5.000) vì tam giác vùng khớp không được gộp, phần
  còn lại phải decimate mạnh hơn (lệch max 6,59 mm vs 6,15 mm) — đánh
  đổi có chủ ý để giữ biến dạng khớp. Nút báo cảnh báo khi tỉ lệ <50%
  và gợi ý tăng target.
- **Seed chỉ hồi được một phần quad gốc:** ở target 5.000, seed
  2.196/9.059 quad gốc (24%) — decimate đã phá phần lớn quad gốc
  trước khi seed; ở 9.500, seed 8.514/9.059 (94%). Gộp cuối V1b
  45°/6 hồi thêm, nhưng trần merge-only ≈ 83,3% vẫn dưới 89,6%
  của Tripo native (xem §6).
- **Gộp greedy không phân biệt được đường chéo quad gốc với cạnh
  giữa 2 quad gốc** (đo ground truth từ `PolygonVertexIndex` của
  file FBX: chỉ **54,2% quad gốc** được khôi phục đúng, **34% quad
  gộp băng qua 2 quad gốc**). Không có cách cục bộ nào phân biệt
  được — đây là giới hạn cố hữu của gộp triangle→quad, chỉ
  QuadriFlow/Instant Meshes (remesh theo field toàn cục) mới làm
  đúng edge flow. Quad gộp vẫn hợp lệ về hình học (lồi, phẳng
  trong ngưỡng) nên dùng được, nhưng đừng mong edge flow giống
  Tripo.
- **Finish pass là đánh đổi xấu:** collapse thêm tới 6× cạnh trung vị
  chỉ tăng tỉ lệ ~1 điểm mà lệch max tăng 6,15 → 13,29 mm. Vì vậy
  finish chỉ chạy khi tris còn >1,10× target, cap 3×.
- **Quad gộp là quad hình học**, không có edge loop theo khớp như
  Tripo/QuadriFlow nên biến dạng khi rig/animation sẽ kém hơn
  retopo native. Đây là giới hạn của phương pháp, không phải bug.
- **Xuất GLB triangulate lại quad** (đúng như chính Tripo đã ghi).
  **Xuất FBX giữ quad chưa hỗ trợ** ở bản này — writer
  (`js/exporter/fbx-binary.js`) hiện chỉ ghi tam giác; sửa writer
  là vòng riêng (chạm đường xuất FBX chung, rủi ro hồi quy cao).
  Cấu trúc quad vẫn lưu trong `geometry.userData.retopo.quadList`
  để vòng sau dùng.
- **Tripo mất UV khi retopo; nút này GIỮ UV** (meshopt chỉ remap
  index + weld key gồm UV) — đây là điểm hơn Tripo, nhưng UV giữ
  được là UV cũ trên lưới mới (texel density có thể không còn đều
  như trước — kiểm bằng cột UV trong báo cáo).
- **Không giữ được rig/skin theo cách Tripo làm** (Tripo rig lại
  từ đầu sau retopo). Nút này giữ skin weights theo đỉnh còn sống
  (đo ở cột Skin trong báo cáo) — đủ cho chỉnh sửa tiếp trong
  studio, nhưng clip animation cũ nên test lại trước khi xuất.
- Mesh có **morph-target thì bị bỏ qua** (không decimate để tránh
  hỏng morph) — báo rõ trong bảng.
- Độ lệch bề mặt đo 1 chiều (gốc → mới), 2.000 mẫu; nếu >5% mẫu
  phải fallback đo tới đỉnh thì báo "xấp xỉ".
- Muốn chất lượng đúng bằng Tripo native thì chỉ có gọi **Tripo API**
  (cần key + credits + upload file lên server họ) — cần user duyệt
  riêng, không làm trong vòng này.

## 6. Kiểm chứng (số đo thật, 2026-12-03 — vòng 2)

Xem `~/workspace/.shot-retopo2/REPORT.md` (harness jsdom **84/84
PASS** + trình duyệt thật **23/23 PASS**, số đo trước/sau trên cả
2 file Tripo + 1 file tam giác dày + 1 file FBX 7500). Tóm tắt
(vòng 1 trong ngoặc để so sánh):

| File / target | Tris trước → sau | Quads | Tỉ lệ quad | Lệch max | Seed | Thời gian |
|---|---|---|---|---|---|---|
| tripo_convert, target 5.000 (Hữu cơ) | 19.168 → 10.594 | 4.175 | **65,0%** (42,2%) | 6,15 mm | 2.196/9.059 | jsdom ~2 s / trình duyệt 3,4 s |
| tripo_convert, target 9.500 (Hữu cơ) | 19.168 → 19.000 | 8.633 | **83,3%** (63,3%) | 1,26 mm | 8.514/9.059 | — |
| tripo_convert, target 10.000 (chỉ gộp) | 19.168 → 19.168 | 8.682 | **82,8%** (63,7%) | 0,000 mm | — | — |
| tripo_convert, target 5.000 (Cứng) | 19.168 → 10.000 | 3.562 | 55,3% | — | — | — |
| tripo_rigging (65 xương), target 5.000 | 19.168 → ~10.500 | 3.802 | **56,5%** (40,9%*) | 6,59 mm | 2.071/9.059 | jsdom ~2 s |
| tripo_rigging (65 xương), target 9.500 | 19.168 → 19.000 | 8.192 | **75,8%** (57,5%*) | 1,00 mm | 8.088/9.059 | — |
| kiem hiep.glb (1,9M tris), target 25.000 | 1.897.430 → 49.972 | 18.899 | **60,8%** (43,6%) | 1,93 mm | GLB fallback (0) | jsdom ~18 s |
| lenhhosungv2f.fbx (FBX 7500, toàn tris), target 5.000 | 16.000 → 9.999 | 3.571 | 55,6% | 12,94 mm | 0/0 (đúng — file không có quad) | — |

\* Số vòng 1 của rigging đã hiệu chỉnh lại (bản gốc bị nhiễm bug
wrapper meshopt).

Giữ nguyên trong mọi ca: UV (count khớp + trong [0,1]), skin
weights (tổng ≈ 1), đủ 65 xương trên file rigging, model gốc
trong scene không đổi (chạy trên clone; Áp dụng/Khôi phục đã kiểm
bằng chuột thật trên trình duyệt). Trình duyệt chạy ~3,4 s cho
target 5.000 (vòng 1: 12,1 s — nhanh hơn vì meshopt đã vá).

**Khoảng cách còn lại tới Tripo native 89,6% (nói thật):** ở
target 5.000 còn thiếu **24,6 điểm** (65,0% vs 89,6%); ở 9.500
còn thiếu **6,3 điểm** (83,3%); trần merge-only ≈ 83,3%. Muốn
bằng Tripo native thì cần remesh theo field toàn cục
(QuadriFlow/Instant Meshes WASM) hoặc gọi Tripo API — cả hai đều
là vòng riêng, không làm trong vòng này (xem nghiên cứu
`~/workspace/.shot-retopo2/research/EVAL-WASM-TRIPO-API.md`).
