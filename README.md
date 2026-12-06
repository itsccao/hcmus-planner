# HCMUS Planner

HCMUS Planner giúp bạn thử nhiều cách xếp lịch từ danh sách lớp mở của HCMUS. Chọn những môn bạn muốn học, xem các lịch không trùng giờ rồi lưu những lịch bạn ưng ý. Tiện ích chạy trên trình duyệt nhân Chromium như Chrome, Edge, Brave, ...

## Cài đặt

1. Mở `chrome://extensions` trên Chrome hay các trình duyệt khác.
2. Bật **Chế độ dành cho nhà phát triển** rồi chọn **Tải tiện ích đã giải nén**.
3. Chọn thư mục chứa `manifest.json`. Bạn có thể ghim **HCMUS Planner** lên thanh công cụ để mở nhanh.

Nếu vừa cập nhật mã nguồn, hãy bấm **Tải lại** trên trang quản lý tiện ích.

## Tìm một lịch phù hợp

Mở **Tạo lịch học bằng tổ hợp**, đánh dấu các môn bạn muốn học rồi bấm **Tìm tổ hợp**. Chọn một kết quả bên trái để xem lịch tuần bên phải.

Nếu đã ưng một lớp, bấm biểu tượng ghim trên ô lịch. Những tổ hợp tiếp theo sẽ giữ nguyên lớp đó cùng ngày, giờ và phòng học. Khi thấy một lịch phù hợp, bấm **Lưu lịch**. Bạn vẫn có thể xem và lưu thêm các tổ hợp khác.

![Danh sách tổ hợp ở cột trái và các lớp có nút ghim trên lưới tuần](demo/04-to-hop.png)

## Chức năng khác

- Sau khi đăng nhập Portal, bấm **Tải danh sách từ Portal**. Nếu đã có tệp Excel hoặc CSV UTF-8, bạn có thể dùng **Import**. Chọn **Tải về máy** để lưu danh sách thành Excel hoặc CSV.
- Bạn cũng có thể tự xếp từng lớp bằng nút **Thêm** hoặc kéo thả vào ngày phù hợp. Tiện ích sẽ báo các buổi trùng giờ khi bạn bấm lưu.
- Mở **Các TKB đã lưu** trên thanh công cụ của planner để xem lại lịch theo tên môn và ngày lưu. Bạn có thể đánh dấu nhiều lịch để xóa cùng lúc.
- Muốn đưa lịch vào Google Calendar, bấm **Chép sang Google Calendar**, chọn khoảng ngày rồi tải tệp `.ics` để nhập. Ngày bắt đầu được điền sẵn là hôm nay theo giờ Việt Nam.
- Bấm **Thời gian biểu** để tra giờ từng tiết tại Nguyễn Văn Cừ và Linh Trung.
- Dùng nút mặt trời hoặc mặt trăng để đổi giao diện. Trong **Cài đặt**, bạn có thể xem phiên bản, đọc Credit hoặc xóa lịch và danh sách lớp đã lưu sau khi xác nhận.

## Credit

| Tên | Nguồn |
| --- | --- |
| Biểu tượng SVG | [Reicon](https://reicon.dev/) |
| Bảng màu GitHub | [Primer](https://github.com/primer/primitives) |
| Font Be Vietnam Pro | [Be Vietnam Pro](https://github.com/bettergui/BeVietnamPro) · [SIL OFL 1.1](fonts/OFL.txt) |
| Đọc và xuất Excel | [SheetJS Community Edition 0.20.3](https://docs.sheetjs.com/docs/getting-started/installation/standalone/) · [Apache 2.0](js/vendor/LICENSE-SheetJS.txt) |
| Thời gian biểu của trường | [Sổ tay Sinh viên HCMUS](https://stsv.hcmus.edu.vn/phan-bo-gio-hoc) |

## License

> [!NOTE]
> Mã nguồn của dự án dùng [GNU General Public License v3.0](./LICENSE). Các tài nguyên bên thứ ba giữ giấy phép riêng. Xem nguồn của chúng trong phần Credit.
