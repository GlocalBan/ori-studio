# ORI Studio 0.1

Web studio gấp giấy phẳng và cắt giấy, kèm trình lưu/phát bài học.

**Phạm vi:** MVP chạy cục bộ; không phải engine origami 3D hoàn chỉnh. Mỗi lần gấp phản xạ phần giấy qua đường nếp gấp, tương đương gấp phẳng 180°. Chưa kiểm tra va chạm, tự xuyên hay khả năng thực hiện bằng giấy thật.

## Chạy

Cần **Node.js 22 trở lên**. Đã chạy test với Node.js 22.16.0. Không cần npm install, API key hay database server.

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

- Hai vùng: bàn gấp/cắt và thành phẩm; responsive trên mobile.
- Gấp nhanh dọc/ngang; đường gấp 2 điểm; nhập tọa độ; nếp núi/thung lũng; mở toàn bộ.
- Khi cắt lìa giấy bằng **L, P, R, T hoặc C**, chọn mảnh muốn giữ, giữ tất cả trong cùng bài hoặc tách thành hai sản phẩm. Với từ ba mảnh trở lên, chọn một mảnh để tách khỏi nhóm còn lại. Các mảnh được xác định khi trải phẳng, có tính đến độ rộng khe cắt.
- **L / P** cắt thẳng hoặc nối tối đa 64 điểm, với khe rộng 0,1–10 mm. Với P, Enter cắt theo nét, Backspace bỏ điểm cuối. Bấm lại điểm đầu hoặc chọn **Xem trước hai phần** để xem trước hai phần của vùng kín có ít nhất 3 đỉnh, kể cả hình lõm. Xóa phần trong, xóa phần ngoài hoặc tách thành hai bài riêng trong thư viện cục bộ. Hai bài giữ lịch sử đến bước đang xem và có thể chỉnh sửa, xuất file độc lập. Đường bao không được tự giao.
- **R / T / C** cắt chữ nhật bo góc, tam giác tùy vị trí đỉnh hoặc ellipse 3–64 cạnh. Kéo và thả để xem trước. Nhấn Esc để hủy. Có thể nhập tâm, kích thước và góc xoay, xem trước rồi bấm **Cắt ngay**.
- Chọn lưới 1–2 mm để cắt chi tiết. Giữ Alt để tạm tắt bám điểm. Mỗi lần cắt xuyên mọi lớp và được lưu thành một bước.
- Lưới 5/10/20 mm, thước, lề tham chiếu, snap lưới/đỉnh/tâm, khóa góc 15°, đo dài/góc, zoom/pan, màu hai mặt giấy.
- Back/Next (undo/redo), timeline, scrubber, phát/tạm dừng, tốc độ theo bước, chế độ học chỉ xem và ghi chú.
- Lưu thư viện và bản nháp bằng IndexedDB; nhập/xuất JSON; xuất SVG/PNG; 4 mẫu có sẵn.
- Nhập ảnh/chụp camera → tách ngưỡng sáng/tối → silhouette 12/16/20/24 ô → bài cắt. Có tùy chọn đối xứng và cảnh báo các vùng rời.

## Thử ngay

Mở **Thư viện → Hoa giấy bốn cánh → Chế độ học**. Bấm Next để làm theo hoặc phát tự động. Vùng đánh dấu trên bàn giấy là thao tác tiếp theo.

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
  src/templates.js               4 bai hoc mau
  tests/                         Unit tests, server tests, browser smoke test
  docs/                          Kien truc, roadmap, bao cao kiem thu
  examples/                      JSON bai hoc nhap truc tiep
```

Xem `docs/ARCHITECTURE.md`, `docs/PRODUCT.md` và `docs/VERIFICATION.md` để biết rõ phạm vi và kết quả kiểm thử.
