# ORI Studio 2

Ứng dụng thiết kế, gấp và cắt giấy theo từng bước ngay trên trình duyệt. Bàn 2D mở mặc định. Để thử gấp theo góc, mở **Thư viện → Nếp đèn lồng 3D → Mở 3D**.

![Nếp đèn lồng với sáu mặt và thanh điều chỉnh góc gấp](docs/screenshots/lantern.png)

[Bàn 2D](docs/screenshots/desktop.png) · [Điện thoại](docs/screenshots/mobile.png) · [Nhân bản quanh tâm](docs/screenshots/radial.png) · [Bài từ ảnh](docs/screenshots/silhouette.png)

## Chạy

Cần **Node.js 22 trở lên**. Đã kiểm thử với Node.js 24.22.3. Không cần npm install, API key hay database server.

```bash
node server.mjs
```

Mở `http://127.0.0.1:5173` trong trình duyệt. Không mở `index.html` trực tiếp bằng file:// vì ứng dụng dùng ES modules.

```bash
npm test
```

Dừng server bằng Ctrl+C. Server mặc định chỉ bind loopback, không public ra mạng. Biến môi trường `PORT` và `HOST` có thể thay đổi. Muốn dùng camera trên điện thoại qua mạng, cần phục vụ bằng HTTPS; HTTP qua IP LAN không tương đương localhost.

## Chỉnh góc nhìn

- Kéo thanh chia giữa hai khung để nới rộng bên cần xem. Nhấp đúp để chia đều. Khi thanh chia có tiêu điểm, dùng ← và → để chỉnh hoặc Enter để đặt lại.
- Bấm biểu tượng lưới cạnh **Công cụ** để thu gọn danh sách. Bấm mũi tên ở cuối hàng phát để ẩn hoặc hiện dải bước.
- Dùng nút hình tròn sáng tối cạnh **Thành phẩm** để đổi nền. Khi phóng to, khung xem giữ màu nền đã chọn.
- Mở **⋯** cạnh **Lưu bài** để xem trạng thái lưu nháp, in bài, nhập hoặc xuất JSON và đọc hướng dẫn.

## Gấp và cắt trong không gian 3D

1. Mở một bài trống. Trong **Nếp gấp**, nhập **Góc gấp mới** từ −180° đến 180°. Chọn hai điểm rồi bấm vào phía muốn lật, hoặc chọn **Gấp dọc** hay **Gấp ngang**.
2. Bấm **3D** để xem. Kéo để xoay, cuộn để thu phóng, kéo chuột phải để di chuyển. Tại bước gấp, dùng thanh trượt, ô nhập chính xác đến 0,1° hoặc bật nút bàn tay và kéo trên giấy. Bấm **Áp dụng** để cập nhật hoặc **Esc** để hủy. Cảnh báo đỏ cho biết các mặt có thể xuyên nhau. Bạn vẫn có thể tiếp tục gấp.
3. Bấm vào một mặt trong khung 3D để đặt bàn cắt. Chọn **Dao xuyên qua** rồi chọn tất cả lớp mở khóa, lớp đầu tiên hoặc các mặt đã đánh dấu. Vẽ trên bàn 2D theo hướng nhìn vuông góc với mặt đã chọn. Nút **Ẩn** chỉ đổi cách xem. Nút **Khóa** loại mặt khỏi vùng cắt.
4. Mở **Đồ họa và giấy mềm** để chỉnh camera, tách lớp, xem FPS, chọn vật liệu, độ dày, độ cứng, giảm chấn và trọng lực. Bật **Mô phỏng giấy mềm**, kéo để uốn, giữ Shift và bấm để ghim hoặc thả điểm. Độ võng chỉ dùng để quan sát. Dữ liệu cắt và bản in giữ nguyên kích thước thiết kế.

Góc chiếu 3D cần WebGL2. Chế độ tự động điều chỉnh độ phân giải trong lúc thao tác, khôi phục bóng và chi tiết khi dừng. Xem [kết quả đo và giới hạn](docs/VERIFICATION.md).

## Công cụ cắt

| Công cụ | Thao tác |
| --- | --- |
| **L** · Cắt thẳng | Kéo hoặc chọn hai điểm. Chỉnh tọa độ, chiều dài, góc và khe cắt. |
| **P** · Cắt nối đoạn | Kéo đỉnh, thêm hoặc xóa điểm. Enter cắt theo nét. Bấm lại điểm đầu hoặc chọn **Khép vùng** để khoanh phần cần cắt. |
| **R**, **T**, **C** | Kéo để xem trước chữ nhật, tam giác hoặc ellipse. Chỉnh bo góc, vị trí đỉnh hoặc số cạnh. Kéo tâm, góc và tay xoay để tinh chỉnh. **Cắt ngay** hoặc Enter mới xác nhận. |
| **Công cụ nâng cao** | Bézier, nét tự do, ngôi sao, cung, đa giác và vành khuyên. Mở **Đối xứng & nhân bản** để lặp vết cắt. |
| **M** · Đo | Đo chiều dài, góc hoặc diện tích vùng. Dùng lưới, đường dẫn và điểm bám để căn chỉnh. Giữ Alt để ngừng bám tạm thời. |

Với vùng kín, chọn xóa phần trong, xóa phần ngoài hoặc lưu thành hai bài riêng. Khi một đường cắt làm giấy rời thành nhiều mảnh, kể cả cắt thẳng, bạn có thể giữ một phần, giữ tất cả hoặc tách mảnh đã chọn khỏi các mảnh còn lại. Hai sản phẩm được lưu cùng lúc vào thư viện. Bấm Esc để hủy bản xem trước.

## Bài học và xuất file

- Thư viện có sáu mẫu. Mở **Chế độ học** để làm theo từng bước, thay đổi tốc độ phát, hoặc dùng **In bài** để in hướng dẫn.
- **Lịch sử** cho phép sửa bước, kéo đổi thứ tự, tạm tắt bước và kiểm tra lại phần còn lại của bài. Chọn **Lưu bản riêng** để tạo một phiên bản, sau đó có thể so sánh hoặc khôi phục.
- **Tạo từ ảnh** hỗ trợ ảnh cục bộ, camera, cắt khung, xoay, tô vùng giữ hoặc bỏ, ngưỡng sáng tối, lưới và đường bao vector. Ảnh được xử lý trên thiết bị.
- Trong 2D, xuất SVG, PNG tối đa 8192 px hoặc in bản cắt 1:1 trên nhiều tờ A4. Chọn tỷ lệ 100%, tắt đầu và chân trang rồi đo ô chuẩn 50 mm. Trong 3D, xuất ảnh PNG hoặc mô hình GLB từ bảng tùy chỉnh.

## Quy ước lưu

**Lưu bài** và **Xuất JSON** lưu toàn bộ timeline, kể cả các bước sau con trỏ hiện tại. Back/Next không xóa bước. Thêm thao tác sau khi Back sẽ tạo nhánh mới và thay nhánh redo sau khi xác nhận.

Dữ liệu thuộc origin của trình duyệt: `localhost`, `127.0.0.1`, cổng khác hoặc trình duyệt khác không dùng chung thư viện. Xóa dữ liệu trình duyệt có thể xóa bài. **Hãy xuất JSON để sao lưu.** Autosave có debounce và không bảo đảm khi đóng tiến trình đột ngột; chờ thông báo đã lưu hoặc bấm Lưu bài.

## Giới hạn và phát triển

- Gấp tuần tự theo trục thẳng. Mô phỏng đàn hồi và phát hiện va chạm là gần đúng. Nếp làm rách mặt liên kết có thể bị từ chối. Cần thử mẫu thật để đánh giá độ bền và trình tự gấp cắt.
- Ảnh có nền tương phản cho kết quả tốt hơn. Kiểm tra các cầu nối mảnh, lỗ và vùng rời. Hình xuất SVG cần được kiểm tra riêng trước khi dùng cho máy cắt.
- Tối đa 200 bước, 3500 đa giác mỗi trạng thái và ngân sách cộng dồn 160.000 đỉnh. File JSON nhập tối đa 2 MB, ảnh tối đa 8 MB và 24 MP.
- Dự án đã kèm các thư viện chạy ngoại tuyến. Khi cần dựng lại các gói từ mã nguồn, chạy `npm ci` rồi `npm run vendor`. Xem [giấy phép](THIRD_PARTY.txt).

[Kiến trúc](docs/ARCHITECTURE.md) · [Phạm vi sản phẩm](docs/PRODUCT.md) · [Kiểm thử](docs/VERIFICATION.md)
