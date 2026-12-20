# ORI Studio 3.0

Thiết kế mẫu giấy, tô màu hai mặt, gấp và cắt theo từng bước trong trình duyệt. Mở **Thư viện → Bình phong hoàng hôn → Mở 3D** để thử một bức tranh trải trên tám mặt giấy.

![Bình phong hoàng hôn sau bảy nếp gấp](docs/screenshots/sunset.png)

[Làm đầy vùng kín](docs/screenshots/fill.png) · [Nét lượn sóng](docs/screenshots/wave.png) · [Giao diện tối](docs/screenshots/night.png) · [Đèn lồng](docs/screenshots/lantern.png) · [Bàn 2D](docs/screenshots/desktop.png) · [Vẽ tự do](docs/screenshots/freehand.png) · [Xem trước nếp gấp](docs/screenshots/fold-preview.png) · [Điện thoại](docs/screenshots/mobile.png) · [Nhân bản quanh tâm](docs/screenshots/radial.png) · [Bài từ ảnh](docs/screenshots/silhouette.png)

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

## Làm đầy nét

1. Bấm **G** rồi kéo bốn đoạn tạo thành hình vuông. Vẽ thêm một elip ở giữa. Có thể bắt đầu từ một đường cắt đang xem trước rồi bấm **G** để đưa đường đó sang bản nháp.
2. Bấm **Tô vùng** và chọn khoảng giữa hình vuông và elip. Giữ Shift để thêm hoặc bớt vùng. Chấm cam đánh dấu đầu hở. Khe gần nhau được gợi ý nối với ngưỡng mặc định 0,5 mm. Đặt ngưỡng 0 để chỉ nhận đường đã khép.
3. Chọn **Tô màu** và chọn mặt giấy, độ đậm. Các lựa chọn khác gồm tẩy màu, cắt đặc, giữ phần trong, tách thành hai sản phẩm và vá giấy. **Áp dụng** hoặc Enter mới xác nhận. Esc bỏ phần chọn. Sau khi áp dụng, dùng **Nét từ bước** để lấy lại các đường vẽ.
4. Với đường hở, chọn **Dày nét**. Chỉnh rộng 0,1–50 mm, đầu tròn, vuông hoặc phẳng. Có thể tạo đường đứt đoạn, lượn sóng, răng cưa và hai đường song song. Nét liền vẽ bằng bút có áp lực dùng đầu tròn khi bật **Theo lực bút**.

Trong **Chọn**, kéo nét để di chuyển, kéo điểm để sửa hoặc kéo khung để chọn nhiều nét. Giữ Alt khi kéo để khoanh vùng. **Lớp nét** cho đổi tên, xếp thứ tự, khóa và ẩn. **Chỉnh sửa vector** hỗ trợ nhân đôi, xoay, đổi cỡ, nối, chia, làm mượt và phép toán vùng. Để lặp dọc một đường, chọn mẫu rồi giữ Shift chọn đường dẫn cuối cùng.

Tô màu và tẩy màu giữ nguyên kích thước giấy. Cắt bỏ cả phần màu trên giấy bị loại. **Vá giấy** thêm lại giấy trống trong giới hạn tờ gốc. Khi còn nếp gấp, ứng dụng chỉ vá trên những mặt còn tồn tại và có dữ liệu trước khi cắt. Nếu đã tạo nếp mới sau khi cắt hoặc mặt đã biến mất, dùng **Mở hết giấy** trước khi vá.

## Mở một nếp và kiểm tra lớp giấy

1. Gấp dọc, gấp ngang rồi cắt một lỗ xuyên cả bốn lớp. Rê lên giấy và bấm **4 lớp** để xem mặt nào nằm trên, mặt nào bị khóa. Bật **Tách lớp** rồi kéo thanh khoảng cách để kiểm tra từng mặt. Đóng bảng để tiếp tục vẽ.
2. Chọn **Mở ngang** để mở nếp dọc hoặc **Mở dọc** để mở nếp ngang. Ứng dụng tô sáng nếp mới nhất theo hướng chọn. Đổi nếp trong danh sách nếu cần. Dùng **Nếp gấp** để chọn cả nếp chéo.
3. Chọn **Áp dụng** để thêm một bước hoặc **Esc** để hủy. Mỗi lần chỉ thay đổi một nếp. Sau khi mở lần lượt cả hai nếp, tờ giấy còn bốn lỗ. Nếu một nếp bị giữ ở giao điểm, hãy mở nếp được chỉ báo trước.

Nét xanh đứt là nếp thung lũng, nét tím gạch chấm là nếp núi. Vạch đỏ chéo đánh dấu phần giấy sẽ bị cắt bỏ. Có thể bật tắt từng dấu trong bảng lớp.

[Mở ngang](docs/screenshots/open-horizontal.png) · [Tách lớp](docs/screenshots/layers.png) · [Vùng sắp cắt](docs/screenshots/layers-cut.png)

## Chỉnh góc nhìn

- Bấm **⋯ → Giao diện** để chọn sáng, tối hoặc tương phản cao. Dùng **Shift + G** để bật hoặc tắt lưới.
- **Tương phản** trên **Bàn gấp & cắt** mặc định bật. Mặt trước sáng, mặt sau xanh nhạt. Bấm nút hình tròn cạnh nút lưới để xem màu giấy thật. Khung **Thành phẩm** và bản xuất luôn giữ màu giấy đã chọn.
- Khi chọn phía cần gấp, màu xanh ngọc đánh dấu phần sắp lật, đường viền xanh dương chỉ nơi phần giấy sẽ đáp xuống. Mũi tên cho biết chiều gấp.
- Kéo thanh chia giữa hai khung để nới rộng bên cần xem. Nhấp đúp để chia đều. Khi thanh chia có tiêu điểm, dùng ← và → để chỉnh hoặc Enter để đặt lại.
- Bấm biểu tượng lưới cạnh **Công cụ** để thu gọn danh sách. Bấm mũi tên ở cuối hàng phát để ẩn hoặc hiện dải bước.
- Dùng nút hình tròn sáng tối cạnh **Thành phẩm** để đổi nền. Khi phóng to, khung xem giữ màu nền đã chọn.
- Mở **⋯** cạnh **Lưu bài** để xem trạng thái lưu nháp, in bài, nhập hoặc xuất JSON và đọc hướng dẫn.

## Gấp và cắt trong không gian 3D

1. Mở một bài trống. Trong **Nếp gấp**, nhập **Góc gấp mới** từ −180° đến 180°. Chọn hai điểm rồi bấm vào phía muốn lật, hoặc chọn **Gấp dọc** hay **Gấp ngang**.
2. Bấm **3D**. Trên máy tính, mô hình chiếm khoảng 2/3 chiều rộng hai khung. Kéo vách chia để đổi tỉ lệ riêng cho từng chế độ. Chọn **Xoay** rồi kéo, cuộn để thu phóng, giữ phím cách hoặc chuột phải và kéo để di chuyển. Bấm **Home** để căn lại. Giữ Shift khi bấm một mặt của khối định hướng để nhìn từ phía đối diện.
3. Chọn **Gấp / mở**. Kéo trên mặt để vạch nếp mới, dùng **Đổi phía** để lật phía kia. Kéo nút tròn trên một nếp cũ để chỉnh góc hoặc nhập chính xác đến 0,1°. **Áp dụng** ghi thêm bước mới. Cảnh báo đỏ cho biết các mặt có thể xuyên nhau. Bạn vẫn có thể tiếp tục gấp.
4. Dùng **Chọn mặt** hoặc bắt đầu vẽ trên mặt muốn cắt. Chọn **Dao xuyên qua** cho tất cả lớp mở khóa, lớp đầu tiên hoặc các mặt đã đánh dấu. Trong **Vẽ cắt**, đường vẽ bám mặt phẳng ban đầu và dao đi vuông góc với mặt đó. Xem vết cắt trên cả hai khung rồi xác nhận. **Ẩn** chỉ đổi cách xem. **Khóa** loại mặt khỏi vùng cắt.
5. Mở **Đồ họa và giấy mềm** để chỉnh camera, tách lớp, xem FPS, chọn vật liệu, độ dày, độ cứng, giảm chấn và trọng lực. Bật **Mô phỏng giấy mềm**, kéo để uốn, giữ Shift và bấm để ghim hoặc thả điểm. Độ võng chỉ dùng để quan sát. Dữ liệu cắt và bản in giữ nguyên kích thước thiết kế.

[Chỉnh nếp 3D](docs/screenshots/hinges.png) · [Vẽ cắt trên giấy](docs/screenshots/direct-cut.png)

Góc chiếu 3D cần WebGL2. Chế độ tự động điều chỉnh độ phân giải trong lúc thao tác, khôi phục bóng và chi tiết khi dừng. Xem [kết quả đo và giới hạn](docs/VERIFICATION.md).

### Nếp chính xác và gấp nhiều lần

- **Nhập đường gấp** nhận hai điểm chuẩn. Có thể dựng đường song song cách đường chuẩn một khoảng có dấu, dựng đường vuông góc tại vị trí cách A một khoảng hoặc gấp cho A trùng B.
- **Gấp quạt và đối xứng** tạo các nếp xen kẽ theo chiều ngang hoặc dọc trên toàn khổ đang làm việc. Chọn từ 2 đến 24 dải. Xác nhận một lần, hoàn tác từng nếp. **Hai mép** gấp hai cạnh đối diện vào giữa.
- Trong **Chọn mặt**, Shift + bấm để đánh dấu thêm các mặt. Mở tùy chỉnh 3D để nhìn xuyên lớp, xem riêng mặt được chọn, thử giấy mỹ thuật, giấy bóng hoặc giấy bán trong suốt.

## Công cụ cắt

| Công cụ | Thao tác |
| --- | --- |
| **L** · Cắt thẳng | Kéo hoặc chọn hai điểm. Chỉnh tọa độ, chiều dài, góc và khe cắt. |
| **P** · Cắt nối đoạn | Kéo đỉnh, thêm hoặc xóa điểm. Enter cắt theo nét. Bấm lại điểm đầu hoặc chọn **Khép vùng** để khoanh phần cần cắt. |
| **R**, **T**, **C** | Kéo để xem trước chữ nhật, tam giác hoặc ellipse. Chỉnh bo góc, vị trí đỉnh hoặc số cạnh. Kéo tâm, góc và tay xoay để tinh chỉnh. **Cắt ngay** hoặc Enter mới xác nhận. |
| **Công cụ nâng cao** | Bézier, nét tự do, ngôi sao, cung, đa giác và vành khuyên. Mở **Đối xứng & nhân bản** để lặp vết cắt. |
| **M** · Đo | Đo chiều dài, góc hoặc diện tích vùng. Dùng lưới, đường dẫn và điểm bám để căn chỉnh. Giữ Alt để ngừng bám tạm thời. |

Với vùng kín, chọn xóa phần trong, xóa phần ngoài hoặc lưu thành hai bài riêng. Khi một đường cắt làm giấy rời thành nhiều mảnh, kể cả cắt thẳng, bạn có thể giữ một phần, giữ tất cả hoặc tách mảnh đã chọn khỏi các mảnh còn lại. Hai sản phẩm được lưu cùng lúc vào thư viện. Bấm Esc để hủy bản xem trước.

### Vẽ tự do

1. Vào **Công cụ nâng cao → Tự do**, giữ và kéo để vẽ. Thả tay để xem trước.
2. Kéo **Độ mượt** trong phần tùy chỉnh. Mức mặc định là 60%. Kéo về 0% để bám sát nét tay hoặc tăng lên để giảm rung. Có thể chỉnh lại nhiều lần trước khi cắt. Trên điện thoại, bấm **Tùy chỉnh** để mở thanh trượt.
3. Đặt **Độ rộng khe (mm)** để chọn bề rộng vết cắt. Nét đỏ hiển thị rộng tối thiểu 2,6 px để dễ nhìn khi thu nhỏ. Bản cắt vẫn dùng số đo theo mm.
4. Chọn **Cắt theo nét** để cắt dọc đường vẽ, **Khép vùng** để chọn phần giữ lại hoặc **Hủy** để vẽ lại.

## Bài học và xuất file

- Thư viện có bảy mẫu. Mở **Chế độ học** để làm theo từng bước, thay đổi tốc độ phát, hoặc dùng **In bài** để in hướng dẫn.
- **Lịch sử** cho phép sửa bước, kéo đổi thứ tự, tạm tắt bước và kiểm tra lại phần còn lại của bài. Chọn **Lưu bản riêng** để tạo một phiên bản, sau đó có thể so sánh hoặc khôi phục.
- **Tạo từ ảnh** hỗ trợ ảnh cục bộ, camera, cắt khung, xoay, tô vùng giữ hoặc bỏ, ngưỡng sáng tối, lưới và đường bao vector. Ảnh được xử lý trên thiết bị.
- Trong 2D, xuất SVG, PNG tối đa 8192 px hoặc in bản cắt 1:1 trên nhiều tờ A4 hoặc A3. Chọn Lưu dưới dạng PDF trong hộp thoại in để tạo PDF. Chọn tỷ lệ 100%, tắt đầu và chân trang rồi đo ô chuẩn 50 mm. Trong 3D, xuất ảnh PNG hoặc mô hình GLB từ bảng tùy chỉnh.

- Trong tùy chọn xuất, **SVG phân lớp** chứa nền giấy, màu hai mặt, nét cắt, nếp và khung hướng dẫn. Mặt sau và khung hướng dẫn ẩn mặc định. **DXF** dùng mm cho các lớp CUT, MOUNTAIN và VALLEY. **Chuỗi SVG** tạo ZIP gồm hình của tờ gốc và mỗi bước.

## Quản lý dự án

Vào **Thư viện** để gắn sao, đặt thư mục, thêm thẻ hoặc khôi phục bài từ thùng rác. **Sao lưu .ori** gồm cả bài đã lưu, bài trong thùng rác và bản nháp. **Nhập .ori** kiểm tra từng bài trước khi lưu các bản sao. Bản nháp nhập lại nằm trong thư mục Bản nháp. Khi tab khác đã lưu thay đổi, ứng dụng đề nghị lưu thành bản sao để giữ cả hai phiên bản.

## Quy ước lưu

**Lưu bài** và **Xuất JSON** lưu toàn bộ timeline, kể cả các bước sau con trỏ hiện tại. Back/Next không xóa bước. Thêm thao tác sau khi Back sẽ tạo nhánh mới và thay nhánh redo sau khi xác nhận.

Định dạng 3 dùng cho nét vector, tô và vá. Nét chưa áp dụng được lưu cục bộ trong bản nháp. JSON của bài chỉ gồm các bước đã xác nhận. Bài cũ vẫn mở được. Khi chỉnh riêng một nếp, ứng dụng dùng định dạng phiên bản 2 và ghi lệnh `refold` tham chiếu nếp gốc. Cần bản ORI Studio hỗ trợ `refold` để đọc lại bài có lệnh này.

Dữ liệu thuộc origin của trình duyệt: `localhost`, `127.0.0.1`, cổng khác hoặc trình duyệt khác không dùng chung thư viện. Xóa dữ liệu trình duyệt có thể xóa bài. **Hãy xuất JSON để sao lưu.** Autosave có debounce và không bảo đảm khi đóng tiến trình đột ngột; chờ thông báo đã lưu hoặc bấm Lưu bài.

## Giới hạn và phát triển

- Gấp tuần tự theo trục thẳng. Mô phỏng đàn hồi và phát hiện va chạm là gần đúng. Nếp làm rách mặt liên kết có thể bị từ chối. Cần thử mẫu thật để đánh giá độ bền và trình tự gấp cắt.
- Ảnh có nền tương phản cho kết quả tốt hơn. Kiểm tra các cầu nối mảnh, lỗ và vùng rời. Hình xuất SVG cần được kiểm tra riêng trước khi dùng cho máy cắt.
- Tối đa 200 bước, 3500 đa giác mỗi trạng thái và ngân sách cộng dồn 160.000 đỉnh. JSON nhập tối đa 32 MB với phiên bản 3 và 2 MB với các phiên bản cũ. Gói .ori nhập tối đa 128 MB. Ảnh tối đa 8 MB và 24 MP. Mỗi bản nháp hỗ trợ tối đa 512 nét và 12.000 điểm.
- Dự án đã kèm các thư viện chạy ngoại tuyến. Khi cần dựng lại các gói từ mã nguồn, chạy `npm ci` rồi `npm run vendor`. Xem [giấy phép](THIRD_PARTY.txt).

[Kiến trúc](docs/ARCHITECTURE.md) · [Phạm vi sản phẩm](docs/PRODUCT.md) · [Kiểm thử](docs/VERIFICATION.md)
