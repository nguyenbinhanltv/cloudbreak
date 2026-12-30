# XÉ MÂY

Tên tiếng Anh: **CLOUDBREAK**. [Read this in English](README.md)

Chơi tại: **https://cloudbreak.alandev.io.vn**

Game đua xe arcade 3D trên những cung đèo Việt Nam, chạy ngay trong trình duyệt. Sáu đường đua phỏng theo đèo thật, bốn xe, tối đa bảy đối thủ ở bốn mức độ khó, bảy kiểu thời tiết và một giải vô địch qua tất cả các đèo.

| Đường đua | Chiều dài | Độ khó | Thời tiết gốc |
|---|---|---|---|
| **Hải Vân:** Biển trên tầng mây | 3,6 km | Trung bình | Bình minh vàng |
| **Khau Phạ:** Mùa vàng | 3,8 km | Trung bình | Hoàng hôn vàng |
| **Vĩnh Hy:** Bờ biển lam ngọc | 4,5 km | Trung bình | Trưa nhiệt đới |
| **Ô Quy Hồ:** Biển mây | 4,2 km | Khó | Trên tầng mây |
| **Ngoạn Mục:** Rơi tự do | 3,4 km | Rất khó | Hoàng hôn vàng |
| **Mã Pì Lèng:** Vực xanh ngọc | 3,2 km | Rất khó | Hoàng hôn vàng |

Đường nào cũng chạy được trong cả bảy kiểu thời tiết.

| Xe | Đặt tên theo | Tốc độ tối đa | 0–100 km/h | Tính cách |
|---|---|---|---|---|
| **SAO LA** | sao la | 235 km/h | 4,5 giây | V8, việc gì cũng giỏi |
| **BÁO GẤM** | báo gấm | 228 km/h | 4,4 giây | bốn xi-lanh, nhẹ, giỏi nhất ở cua gắt |
| **TRĨ SAO** | trĩ sao | 244 km/h | 4,8 giây | V12, thân dài, hợp đường thoáng và nhanh |
| **BÒ TÓT** | bò tót | 238 km/h | 3,9 giây | V8 lớn, nặng, thoát cua mạnh nhất |

**Các kiểu chơi:** Đua nhanh, Đua thời gian, Thử thách drift, Chạy tự do và Giải vô địch: mỗi đèo một cuộc đua với cùng bảy đối thủ, chung một bảng điểm.

## Chạy game

Cần Node.js 22.12 trở lên và một trình duyệt có WebGL 2.

```bash
npm install
```

```bash
npm run dev
```

Mở http://127.0.0.1:5317. Bản phát hành:

```bash
npm run build
```

```bash
npm run preview
```

Nhấp đúp vào `index.html` thì game không chạy: trình duyệt chỉ tải mã của game từ một máy chủ web.

## Đưa lên mạng

Chép toàn bộ nội dung `dist/` lên máy chủ web bất kỳ, vào thư mục nào cũng được. Tất cả là tệp tĩnh với đường dẫn tương đối, không cần cấu hình gì thêm. Hãy dùng https: chỉ ở đó (và trên localhost) trình duyệt mới cho phát tiếng động cơ, tiếng lốp và tiếng gió.

Thư mục này nặng khoảng 340 MB. Người chơi tải khoảng 3,5 MB để vào menu, sau đó tải những gì đường đua đã chọn cần: 42 đến 60 MB ở mức Cao, 20 đến 29 MB ở mức Thấp. Địa chỉ của mỗi tệp có kèm phiên bản, nên sau khi cập nhật không ai chạy phải tệp cũ còn trong bộ nhớ trình duyệt.

Đồ họa **Tự động** bắt đầu ở mức Cao trên máy tính, mức Vừa trên máy có chip đồ họa yếu, mức Vừa hoặc Thấp trên điện thoại và máy tính bảng. Nếu hình vẫn giật, game sẽ đề nghị chuyển xuống mức thấp hơn.

Cách game được đưa lên địa chỉ của nó và cách quay về bản trước: `docs/DEPLOYMENT.md` (tiếng Anh).

## Điều khiển

| | Bàn phím | Tay cầm |
|---|---|---|
| Ga | W, ↑ | RT |
| Phanh, lùi | S, ↓ | LT |
| Đánh lái | A D, ← → | Cần trái, phím chữ thập |
| Drift | Space (giữ) | A, B |
| Tăng đà | Shift (giữ) | X, RB |
| Đổi góc nhìn | C | Y |
| Đưa xe về đường | R | Back |
| Chụp ảnh | F | |
| Tạm dừng | Esc, P | Start |

Trên điện thoại, xoay ngang máy. Nút cảm ứng hiện ra tự động; độ đậm của nút và chế độ tự động lên ga nằm trong **Cài đặt**. Khi xe bị kẹt hoặc quay ngược chiều, nút **Đưa xe về đường** sẽ hiện ra.

**Drift:** chạy trên khoảng 60 đến 75 km/h tùy xe, đánh lái rồi giữ Space. **Đà** đầy lên nhờ drift, ra cua gọn, vượt sát đối thủ, tiếp đất thẳng và giữ line. Khi đà đầy, giữ Shift để đi từ *Bứt Tốc* lên *Vượt Gió* rồi *Phá Giới Hạn*.

**Đua thời gian:** lượt nhanh nhất của bạn chạy cùng dưới dạng một chiếc xe ánh sáng. Nó không va chạm với gì cả và mờ đi khi bạn tới gần.

## Cấu trúc

```
src/core       vòng lặp, tải tài nguyên, nhập liệu, lưu dữ liệu, bộ dựng hình
src/config     xe, thời tiết, mức đồ họa, danh sách đường đua
src/tracks     sáu con đường, mỗi đường một thư mục cho thế giới của nó
src/world      đường, địa hình, rừng, đá, công trình, biển, trời
src/vehicle    vật lý, drift, đà, giảm xóc, mô hình xe
src/racing     luật đua, checkpoint, đối thủ máy, line đua
src/camera     camera bám đuổi, điện ảnh, chụp ảnh
src/effects    khói, tia lửa, vệt lốp, hậu kỳ
src/audio      động cơ và âm thanh, tổng hợp hoàn toàn bằng mã
src/ui         menu, HUD, kết quả
src/i18n       chữ tiếng Anh và tiếng Việt
blender/       script Python dựng xe, địa hình, cây, đá, công trình
public/        tài nguyên đã đóng gói
dev/           trang xem thử từng phần, không nằm trong bản dựng
tools/         kiểm tra, chụp màn hình, xuất âm thanh, nén texture
```

Mọi thứ trên đường đua bám theo một đường tim duy nhất, `src/world/RoadPath.ts`: mặt đường, va chạm, đối thủ, bản đồ nhỏ, lan can và cả địa hình dựng trong Blender. Mỗi con đường là một tệp như `src/tracks/HaiVan.ts`. Sau khi sửa, chạy `npm run track:export` rồi dựng lại địa hình của nó để hai bên khớp nhau.

Xe được mô phỏng 120 bước mỗi giây trên mặt đường tính bằng công thức, không dùng Rapier. Rào chắn được kiểm tra bằng công thức ở từng bước nên xe không thể xuyên qua dù ở tốc độ cao, và cả cuộc đua chạy được trong bài kiểm tra tự động không cần trình duyệt.

## Ngôn ngữ

Game có tiếng Anh (mặc định) và tiếng Việt. Đổi ở góc trên bên phải menu chính hoặc trong **Cài đặt**; chữ đổi ngay, kể cả khi đang tạm dừng giữa cuộc đua.

Chữ nằm trong `src/i18n/en.ts` và `src/i18n/vi.ts`. Tên và mô tả của từng đường đua, màu sơn viết cạnh dữ liệu của chúng dưới dạng `{ en, vi }`. Thiếu một câu ở một ngôn ngữ thì dự án không biên dịch được. Tên địa danh, tay đua và chữ trên biển báo giữ nguyên tiếng Việt.

## Thêm đường đua

Viết một `TrackDefinition` mới trong `src/tracks/`, thêm vào `TRACKS` ở `src/config/GameConfig.ts`, rồi mô tả thế giới của nó trong `src/tracks/<id>/world.ts`. Phần lõi của game giữ nguyên. `docs/BUILD_A_TRACK.md` (tiếng Anh) hướng dẫn từng bước.

## Dựng lại tài nguyên

Cần Blender 5.3 và [uv](https://docs.astral.sh/uv/). Mỗi script ghi cách chạy ở đầu tệp, ví dụ:

```bash
blender/vehicles/build.sh
```

`tools/pack-glb.sh` nén GLB bằng Meshopt và WebP. Sau khi sửa một file WebP, chạy `npm run textures`: lệnh này làm mới các bản nén KTX2 mà mức Thấp, Vừa và điện thoại dùng. Thiếu một tài nguyên thì game vẫn chạy với bản thay thế đơn giản.

## Kiểm tra

```bash
npm test
```

```bash
npm run typecheck
```

Các bài kiểm tra chạy trọn cuộc đua ở bốn độ khó, kiểm tra không xe nào vượt rào, chìm xuống đường hay kẹt lại. Thêm `?debug` vào địa chỉ để mở bộ công cụ thử `vetnang` trong console.

Lộ trình ở `docs/ROADMAP.md`; tài liệu cho người phát triển ở `docs/ARCHITECTURE.md`. Mỗi đèo có tư liệu thực địa (`docs/<ID>_REFERENCE.md`) và bố cục của đường đua (`docs/WORLD_<ID>.md`). Các tài liệu này viết bằng tiếng Anh, trừ lộ trình.

## Giấy phép

Xe, đường, phong cảnh, texture và âm thanh đều được làm riêng cho game này. Game còn dùng three.js, meshoptimizer, bộ giải nén Basis Universal kèm bộ giải nén Zstandard, và hai phông chữ Archivo, Saira. Giấy phép của chúng nằm trong `THIRD-PARTY-LICENSES.txt`; tệp này đi kèm bản dựng và có liên kết trong **Cài đặt**.

Tư liệu thực địa trong `docs/` được tính từ OpenStreetMap (© OpenStreetMap contributors, ODbL) và độ cao SRTM.
