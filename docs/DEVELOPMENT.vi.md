# Phát triển

[English](DEVELOPMENT.md) | [Về trang chính](../README.vi.md)

Cách chạy và dựng game nằm trong [README](../README.vi.md#chạy-trên-máy-của-bạn). Trang này gồm những điều người phát triển cần biết tiếp theo. Các hệ thống phối hợp với nhau thế nào thì xem [ARCHITECTURE.md](ARCHITECTURE.md) (tiếng Anh).

## Các thư mục

```
src/core       vòng lặp, tài nguyên, nhập liệu, lưu dữ liệu, bộ dựng hình
src/config     xe, thời tiết, mức đồ họa, danh sách đường đua
src/tracks     sáu con đường, mỗi đường một thư mục cho thế giới của nó
src/world      đường, địa hình, rừng, đá, công trình, biển, trời
src/vehicle    vật lý, drift, đà, giảm xóc, mô hình xe
src/racing     luật đua, checkpoint, đối thủ máy, line đua
src/camera     camera bám đuổi, điện ảnh, chụp ảnh
src/effects    khói, tia lửa, vệt lốp, hậu kỳ
src/features   các tính năng thêm sau, mỗi tính năng có công tắc trong flags.ts
src/audio      động cơ và âm thanh, tổng hợp hoàn toàn bằng mã
src/ui         menu, HUD, kết quả
src/i18n       chữ tiếng Anh và tiếng Việt
src/host       những gì khác nhau giữa web thường, itch.io và khung của RUN
blender/       script Python dựng xe, địa hình, cây, đá, công trình
public/        tài nguyên đã đóng gói
dev/           trang xem thử từng phần, không nằm trong bản dựng
tools/         kiểm tra, chụp màn hình, xuất âm thanh, nén texture
tests/         các bài kiểm tra tự động, có cả những cuộc đua trọn vẹn
deploy/, k8s/  image và cluster
itch/          bản cho itch.io, xem itch/README.md
run/           bản cho run.world, xem run/README.md
```

## Đưa lên máy chủ bất kỳ

Chép toàn bộ nội dung `dist/` lên máy chủ web bất kỳ, vào thư mục nào cũng được. Tất cả là tệp tĩnh với đường dẫn tương đối, không cần cấu hình gì thêm. Nhấp đúp vào `index.html` thì game không chạy: trình duyệt chỉ tải mã của game từ một máy chủ web. Hãy dùng https: chỉ ở đó (và trên localhost) trình duyệt mới cho phát tiếng động cơ, tiếng lốp và tiếng gió.

Thư mục này nặng khoảng 360 MB. Người chơi tải 1,2 đến 1,6 MB thì menu hiện, sau đó tải những gì đường đua đã chọn cần: 29 đến 45 MB ở mức Cao, 16 đến 25 MB ở mức Thấp. Địa chỉ của mỗi tệp có kèm phiên bản, nên sau khi cập nhật không ai chạy phải tệp cũ còn trong bộ nhớ trình duyệt.

Địa chỉ chính thức của game chạy trên một cluster. Mỗi lần đẩy lên `main`, game được kiểm tra, đóng thành image, chạy thử rồi phát hành, sau đó Argo CD đưa lên cluster. [DEPLOYMENT.md](DEPLOYMENT.md) (tiếng Anh) mô tả đường đi và cách quay về bản trước.

## Mức đồ họa

Đồ họa **Tự động** bắt đầu ở mức Cao trên máy tính, mức Vừa trên máy có chip đồ họa yếu, mức Vừa hoặc Thấp trên điện thoại và máy tính bảng. Nếu hình vẫn giật, game sẽ đề nghị chuyển xuống mức thấp hơn.

## Ngôn ngữ

Game có tiếng Anh (mặc định) và tiếng Việt. Đổi ở góc trên bên phải menu chính hoặc trong **Cài đặt**; chữ đổi ngay, kể cả khi đang tạm dừng giữa cuộc đua.

Chữ nằm trong `src/i18n/en.ts` và `src/i18n/vi.ts`. Tên và mô tả của từng đường đua, màu sơn viết cạnh dữ liệu của chúng dưới dạng `{ en, vi }`. Thiếu một câu ở một ngôn ngữ thì dự án không biên dịch được. Tên địa danh, tay đua và chữ trên biển báo giữ nguyên tiếng Việt.

## Vật lý

Game không dùng thư viện vật lý như Rapier. Mặt đường và rào chắn là các công thức dọc theo đường tim trong [`src/world/RoadPath.ts`](../src/world/RoadPath.ts), còn xe trong `src/vehicle/` chạy trên những công thức đó. Nhờ vậy cả cuộc đua chạy được trong bài kiểm tra mà không cần trình duyệt.

## Sửa hoặc thêm một con đường

Mỗi con đường là một tệp như `src/tracks/HaiVan.ts`. Sau khi sửa, chạy `npm run track:export` rồi dựng lại địa hình của nó để hai bên khớp nhau.

Để thêm một đường đua, viết một `TrackDefinition` trong `src/tracks/`, thêm vào `TRACKS` ở `src/config/GameConfig.ts`, rồi mô tả thế giới của nó trong `src/tracks/<id>/world.ts`. Phần lõi của game giữ nguyên. [BUILD_A_TRACK.md](BUILD_A_TRACK.md) hướng dẫn từng bước. Một đường đua chia thành những tệp nào: [MULTITRACK.md](MULTITRACK.md). Mã của game gọi những gì: [SYSTEM_APIS.md](SYSTEM_APIS.md). Cả ba viết bằng tiếng Anh.

## Dựng lại tài nguyên

Cần Blender 5.3 và [uv](https://docs.astral.sh/uv/). Mỗi script ghi cách chạy ở đầu tệp, ví dụ:

```bash
blender/vehicles/build.sh
```

`tools/pack-glb.sh` nén GLB bằng Meshopt và WebP. Sau khi sửa một file WebP, chạy `npm run textures`: lệnh này làm mới các bản nén KTX2 mà mức Thấp, Vừa và điện thoại dùng. Thiếu một tài nguyên thì game vẫn chạy với bản thay thế đơn giản.

## Kiểm tra

```bash
npm run typecheck
npm test
```

Lệnh đầu kiểm tra kiểu dữ liệu, lệnh sau chạy mọi bài kiểm tra. `npm test -- tests/driving` chỉ chạy một thư mục. Các công cụ để xem, chạy đua thử và đo một đường đua nằm trong [ARCHITECTURE.md](ARCHITECTURE.md#tools).

Thêm `?debug` vào địa chỉ để mở bộ công cụ thử `vetnang` trong console.

## Tư liệu về đèo thật

Mỗi đèo có tư liệu về nơi thật và bố cục của đường đua, viết bằng tiếng Anh:

| Đèo | Tư liệu | Đường đua |
|---|---|---|
| Hải Vân | [Tư liệu](HAIVAN_REFERENCE.md) | [Đường đua](WORLD_HAIVAN.md) |
| Khau Phạ | [Tư liệu](KHAUPHA_REFERENCE.md) | [Đường đua](WORLD_KHAUPHA.md) |
| Vĩnh Hy | [Tư liệu](VINHHY_REFERENCE.md) | [Đường đua](WORLD_VINHHY.md) |
| Ô Quy Hồ | [Tư liệu](OQUYHO_REFERENCE.md) | [Đường đua](WORLD_OQUYHO.md) |
| Ngoạn Mục | [Tư liệu](NGOANMUC_REFERENCE.md) | [Đường đua](WORLD_NGOANMUC.md) |
| Mã Pì Lèng | [Tư liệu](MAPILENG_REFERENCE.md) | [Đường đua](WORLD_MAPILENG.md) |

Tư liệu dựa trên dữ liệu OpenStreetMap (© OpenStreetMap contributors, ODbL), độ cao SRTM, cùng các bài viết và ảnh đã công bố.
