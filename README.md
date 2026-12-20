# ORI Studio 0.1

Web studio gấp giấy phẳng và cắt giấy, kèm trình lưu/phát bài học.

Mỗi nếp gấp phản xạ phần giấy qua một đường thẳng 180°. Chế độ học minh họa chuyển động bằng phép chiếu phẳng. Ứng dụng chưa mô phỏng va chạm hay kiểm tra khả năng thực hiện trên giấy thật.

![Bàn gấp, thành phẩm và các bước làm hoa giấy tám cánh](docs/screenshots/desktop.png)

[Xem giao diện điện thoại](docs/screenshots/mobile.png) · [Xem bài tạo từ ảnh](docs/screenshots/silhouette.png)

## Chạy

Cần **Node.js 22 trở lên**. Đã kiểm thử với Node.js 24.22.3. Không cần npm install, API key hay database server.

```bash
cd ori-studio
npm run dev
```

Mở `http://127.0.0.1:5173` trong trình duyệt. Không mở `index.html` trực tiếp bằng file:// vì ứng dụng dùng ES modules.

```bash
npm test
```

Dừng server bằng Ctrl+C. Server mặc định chỉ bind loopback, không public ra mạng. Biến môi trường `PORT` và `HOST` có thể thay đổi. Muốn dùng camera trên điện thoại qua mạng, cần phục vụ bằng HTTPS; HTTP qua IP LAN không tương đương localhost.

## Đã có

- Đặt bàn gấp và thành phẩm cạnh nhau trên máy tính. Trên điện thoại, bấm **Thành phẩm** để chuyển qua lại. Có thể phóng to, xoay và đổi nền khi xem chi tiết.
- Gấp nhanh dọc/ngang; đường gấp 2 điểm; nhập tọa độ; nếp núi/thung lũng; mở toàn bộ.
- Khi cắt lìa giấy bằng **L, P, R, T hoặc C**, chọn mảnh muốn giữ, giữ tất cả trong cùng bài hoặc tách thành hai sản phẩm. Với từ ba mảnh trở lên, chọn một mảnh để tách khỏi nhóm còn lại. Các mảnh được xác định khi trải phẳng, có tính đến độ rộng khe cắt.
- **L / P** cắt thẳng hoặc nối tối đa 64 điểm, với khe rộng 0,1–10 mm. Nhập tọa độ theo mm cho L và P. Với P, kéo từng đỉnh để sửa, Enter cắt theo nét, Backspace bỏ điểm cuối. Bấm lại điểm đầu hoặc chọn **Xem trước hai phần** để xem trước hai phần của vùng kín có ít nhất 3 đỉnh, kể cả hình lõm. Xóa phần trong, xóa phần ngoài hoặc tách thành hai bài riêng trong thư viện cục bộ. Hai bài giữ lịch sử đến bước đang xem và có thể chỉnh sửa, xuất file độc lập. Đường bao không được tự giao.
- **R / T / C** cắt chữ nhật bo góc, tam giác tùy vị trí đỉnh hoặc ellipse 3–64 cạnh. Thả chuột để xem trước, kéo tâm để di chuyển, kéo góc để đổi cỡ và kéo nút tròn để xoay. Giữ Shift để khóa tỷ lệ hoặc xoay theo nấc 15°. Dùng phím mũi tên để dịch 1 mm, Alt để dịch 0,1 mm hoặc Shift để dịch 10 mm. Bấm **Chọn phần** để xóa phần trong, xóa phần ngoài hoặc tách đôi. Bấm **Cắt ngay** hoặc Enter để xác nhận vết cắt thông thường, Esc để hủy.
- Chọn lưới 1–2 mm để cắt chi tiết. Giữ Alt để tạm tắt bám điểm. Mỗi lần cắt xuyên mọi lớp và được lưu thành một bước.
- Lưới 5/10/20 mm, thước, lề tham chiếu, snap lưới/đỉnh/tâm, khóa góc 15°, đo dài/góc, zoom/pan, màu hai mặt giấy.
- Xem ảnh thu nhỏ từng bước, kéo thanh thời gian để tua, chỉnh tốc độ phát và ghi chú. Dùng **Chế độ học** để xem hướng dẫn gấp theo chuyển động và **In bài** để in hoặc lưu PDF.
- Thư viện có 5 bài mẫu, tìm kiếm không dấu và nhân bản bài đã lưu. Bản nháp và thư viện lưu bằng IndexedDB. Nhập hoặc xuất JSON để chuyển bài giữa các máy.
- Xuất SVG hoặc PNG từ bước hiện tại, tùy chọn thêm nếp gấp khi trải phẳng. PNG có nền trắng hoặc trong suốt với cạnh dài từ 1.024 đến 4.096 px.
- Nhập ảnh/chụp camera → tách ngưỡng sáng/tối → silhouette 12/16/20/24 ô → bài cắt. Có tùy chọn đối xứng và cảnh báo các vùng rời.

## Thử ngay

Mở **Thư viện → Hoa giấy tám cánh → Chế độ học**. Bấm → để làm theo từng bước hoặc nhấn nút phát tự động. Vùng đánh dấu trên bàn giấy là thao tác tiếp theo.

Mở **Ảnh → bài học → Thử hình trái tim → Tạo bài học**. Hình tạo ra có biên bậc thang do lưới; đây không phải mô hình AI hay quy trình gấp origami 3D từ ảnh.

## Quy ước lưu

**Lưu bài** và **Xuất JSON** lưu toàn bộ timeline, kể cả các bước sau con trỏ hiện tại. Back/Next không xóa bước. Thêm thao tác sau khi Back sẽ tạo nhánh mới và thay nhánh redo sau khi xác nhận.

Dữ liệu thuộc origin của trình duyệt: `localhost`, `127.0.0.1`, cổng khác hoặc trình duyệt khác không dùng chung thư viện. Xóa dữ liệu trình duyệt có thể xóa bài. **Hãy xuất JSON để sao lưu.** Autosave có debounce và không bảo đảm khi đóng tiến trình đột ngột; chờ thông báo đã lưu hoặc bấm Lưu bài.

## Giới hạn

Không có chọn từng lớp, gấp 3D, gấp đường cong, vật lý giấy, AI nhận diện vật thể, tách nền thông minh, crop trong app, tài khoản hay đồng bộ cloud. Nếp núi/thung lũng hiện chỉ chi phối thứ tự hiển thị lớp trong mô hình phẳng. SVG hiện là hình thành phẩm, chưa phải toolpath CNC/laser.

Bộ sinh silhouette loại bỏ vùng nền theo các chữ nhật. Vùng kín bên trong cần dao cắt/đục lỗ và tấm lót; chưa tối ưu quy trình thao tác thật. Không mặc định rằng mọi bài đều làm được chỉ bằng kéo. Trẻ em cần người lớn hướng dẫn khi dùng dụng cụ sắc.

Giới hạn: 200 bước, 3500 polygon mỗi trạng thái, 64 đỉnh mỗi cutter; file JSON 2 MB; ảnh 8 MB/24 MP. Có service worker/app manifest cho cache app shell; chưa xác minh cài đặt PWA và offline reload trên thiết bị thật.

## Cấu trúc

```text
ori-studio/
  index.html / styles.css        Giao dien
  server.mjs                     Static server cuc bo, co security headers
  src/geometry.js                Cat polygon, bien doi affine
  src/engine.js                  Gap/cat/mo giay, replay, validation
  src/planner.js                 Anh nhi phan -> ke hoach cat silhouette
  src/storage.js                 IndexedDB
  src/view.js                    SVG renderer va export
  src/app.js                     Tuong tac, camera, timeline
  src/handles.js                 Di chuyển, đổi cỡ và xoay hình cắt
  src/templates.js               5 bài học mẫu
  tests/                         Unit tests, server tests, browser smoke test
  docs/                          Kien truc, roadmap, bao cao kiem thu
  examples/                      JSON bai hoc nhap truc tiep
```

Xem `docs/ARCHITECTURE.md`, `docs/PRODUCT.md` và `docs/VERIFICATION.md` để biết rõ phạm vi và kết quả kiểm thử.
