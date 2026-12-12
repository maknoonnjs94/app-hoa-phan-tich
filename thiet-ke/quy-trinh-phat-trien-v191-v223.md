# Nhật ký phát triển giao diện / tính năng (v191 → v223)

Nối tiếp `quy-trinh-phat-trien-v167-v182.md` (phiên "Giao diện & tính năng"). Không đụng `kho.bin`, `noi-dung.js`, `phan-dang.js`. Phiên khác soạn câu hỏi vẫn đẩy song song (v193–v203, v211, v213–v214, v216, v221–v222…) → luôn `git pull --rebase origin main` rồi lấy số phiên bản CAO NHẤT + 1 (sw.js `PHIEN_BAN` = giao-bai.js `BAN_APP`). KHÔNG ghi tên SV, tên trường / môn / giảng viên, email thật vào file này (repo công khai).

## Quy trình làm việc đã dùng (bổ sung)
1. Mọi sửa đổi hàm thuần (tính TX, chuyên cần, đồng bộ, nghe chung) đều thử bằng script Playwright / node trong scratchpad: trích đoạn code từ file thật, giả lập `fbDb`, rồi kiểm số liệu. Việc cần đăng nhập Firebase chưa thử trên máy thật thì nói rõ.
2. Sửa file bằng Python phải dùng hàm `rd()`/`wr()` đọc hết rồi mới ghi (từng làm cụt `giao-bai.js` và `sw.js` vì `open(p,'w').write(open(p).read())` → khôi phục bằng `git checkout`).
3. File Excel cho người dùng: dựng bằng `xlsxwriter` (python, có công thức + giá trị đệm, định dạng màu), kiểm công thức bằng LibreOffice (`soffice --headless --convert-to csv`, xóa giá trị đệm để buộc tính lại), dựng ảnh PDF để xem màu. Trong app thì xuất `.xlsx` bằng SheetJS (`vendor/xlsx/`, không có kiểu màu).
4. Gửi file cho người dùng: `SendUserFile` đôi khi không hiện thẻ trên điện thoại → đưa thêm lên Google Drive của họ (không chia sẻ, file có tên SV) và gửi link.
5. KHÔNG đẩy bản mới khi đang có ca thi (người dùng đang mở app thì trang đã tải không đổi, nhưng em đóng/mở lại đúng lúc có thể gặp trang lỗi). Hỏi giờ thi trước.
6. Tin nhắn người dùng luôn: tiếng Việt đơn giản, nêu rõ việc họ phải làm; nhắc dán lại `firestore.rules` mỗi khi luật đổi.

## Tính năng đã thêm
| Phiên bản | Nội dung | File chính |
|---|---|---|
| v195 | **Trả lời góp ý**: GV/QTV trả lời trong `#/gop-y` (`baoLoi.traLoi/traLuc/traBoi`); câu trả lời hiện đầu app của người hỏi (thông báo nhỏ); luật `baoLoi` cho chủ góp ý đọc | giao-bai.js, firestore.rules |
| v196 | **Lên bảng** ở điểm danh: tích "🖍 lên bảng" từng buổi (`diemDanh.bang{uid:true}`), cộng điểm | diem-danh.js |
| v204–205 | **Chia ca thi**: giao một đề cho 2 ca, mỗi ca MỘT `deGiao` riêng, `deGiao.sv=[uid]`, `ca`, `nhomCa`; chia theo STT hoặc chọn tay (xếp A–Z), giờ mở / đóng riêng từng ca, "Tóm tắt giờ", đáp án mở sau ca cuối; luật `baiNop` chỉ cho SV có trong `sv` | giao-bai.js (`GCA`, `veChiaCa`) |
| v206 | **Mã đề cân bằng**: `canBangMa(uids, dsMa, daCo)` chênh tối đa 1 em/mã, ghi `deGiao.maSV{uid:mã}`; `maDeCua()` ưu tiên `maSV` rồi mới hash; nút "⚖️ Cân bằng số lượng các mã" trong Bảng điểm (em đã làm giữ mã) | giao-bai.js |
| v207 | **Quản trị**: nút 🗑 Xóa tài khoản (`qtXoaNguoi`, chỉ QTV: xóa hồ sơ + gỡ khỏi lớp; tài khoản Authentication KHÔNG xóa được từ app → phải vào Firebase Console nếu muốn tạo lại đúng email); form thêm tài khoản bắt buộc chọn vai trò (không mặc định) | tai-khoan.js |
| v208–210 | **Thêm / chuyển SV vào ca** ngay trong Bảng điểm (`themSvVaoCa`): gỡ khỏi ca khác, xếp mã đề ít người nhất; em đã có bài ở ca cũ thì hỏi rồi XÓA bài đó | giao-bai.js |
| v212 | **Xem lại bài trước khi nộp** (một lần) + khung xác nhận nộp ngay trong app (xem CLAUDE.md) | app.js `veXemLai` |
| v213–215 | **Điểm thường xuyên** (tab "🎯 Điểm TX" ở Thống kê): mỗi bài lấy điểm cao nhất, bỏ bài giữa kì THẬT (nhận diện không dấu: tên có "giữa kì" nhưng không phải ôn tập / thi thử / "Bài tập…"), TB 4 bài cao nhất (ver 1) và 3 bài cao nhất (ver 2), thiếu bài tính 0 hoặc chia số bài có; xuất `.xlsx` 3 sheet | thong-ke.js (`tkTxTinh`, `tkXuatTx`) |
| v216–218 | **Điểm cộng chuyên cần** (khung "Tổng hợp chuyên cần"): vắng 0% +0,5; vắng ≤ 30% +0,25; mỗi lần lên bảng +0,1; ba số + ngưỡng chỉnh được (`lop.lich.diemDu/diemVang/nguongVang/diemBang`). % vắng = (vắng + vắng có phép + chưa đánh dấu) / số buổi lớp đã điểm danh; buổi cả lớp chưa điểm danh bị bỏ | diem-danh.js (`ddDiemDi`) |
| v219 | Excel xuất điểm (Điểm TX, Sổ điểm) tự gắn 7 cột chuyên cần qua `ddCongChuyenCan(l, uids)` | diem-danh.js, thong-ke.js, so-diem.js |
| v220 | Giờ đóng bài: cảnh báo khi đặt giờ đã qua (nhắc kiểm tra SÁNG/CHIỀU), ô mặc định +30 phút nếu bài đã đóng; SV bị từ chối nộp thấy dòng đỏ "báo giáo viên, giữ nguyên app" | giao-bai.js |
| v221–223 | **Giảm gọi Firebase** (xem mục dưới) | giao-bai.js |

## Sự cố hạn mức Firebase (10/12) và cách xử lý
- Triệu chứng: Theo dõi báo hàng chục em "mất kết nối", chỉ vài em "đã nộp", Bảng điểm "Hết hạn, chưa bấm nộp"; SV báo đã làm đủ nhưng điểm thấp. Firebase → Firestore → Usage: Writes 20K/20K, Reads 111K/50K (gói Spark). Việc đổi giờ đóng chỉ trùng lúc.
- Nguyên nhân: mỗi SV gửi bài 15 giây/lần (1 đọc + 1 ghi) + mỗi lần chọn đáp án; GV nghe `baiNop` ở 2 chỗ (cảnh báo toàn cục + Theo dõi) nên mỗi lượt ghi bị tính đọc 2 lần. 68 SV × 1 giờ ≈ 17,7 nghìn ghi + 53 nghìn đọc → hết hạn mức; máy chủ từ chối, bài chỉ còn bản cũ trên máy chủ.
- Cứu: bài của SV nằm trong `localStorage` (`bai-lam`); mở lại app (cùng máy, có mạng, đã đăng nhập) thì `kiemTraGiao` gọi `guiBaiGiao()` tự gửi; hạn mức đặt lại ~15:00 giờ VN (nửa đêm giờ Pacific). GV phải GIA HẠN giờ đóng đủ xa (luật chỉ nhận đến giờ đóng + 5 phút). Đừng bấm "Thu bài" hàng loạt trước khi SV gửi xong (bài đã `gv-thu` thì SV không ghi lại được). Em chỉ còn bản cũ: kiểm tra Theo dõi ("Máy chủ ghi X/N câu, cập nhật lúc …"), ảnh màn hình kết quả trên máy em, rồi chọn Mở khóa → 1 (làm tiếp) hoặc sửa điểm tay có ghi chú.
- Nâng Blaze bị Google từ chối thẻ (mã OR_BACR2_31): bật thanh toán quốc tế, dùng thẻ Visa/Mastercard thường, đúng quốc gia hồ sơ thanh toán; không bắt buộc vì hạn mức tự đặt lại hằng ngày.
- Đã giảm (v221–223, `giao-bai.js`): SV đồng bộ 60 giây (`NHIP_DONG_BO`); chọn đáp án gom 6 giây và chỉ ghi; đọc máy chủ (GV thu? máy khác?) 1 trong 2 lần định kì và khi ghi bị từ chối (`kiemTraMayChu`); gửi bài lỗi thử lại 15→30→60→120 giây; một đăng ký nghe `baiNop` cho mỗi đề dùng chung (`ngheBaiNop`: cảnh báo + Theo dõi, người đến sau nhận bản mới nhất ngay); làm mới danh sách đề 15 phút; "mất kết nối" khi quá 150 giây; phát hiện máy khác trong 150 giây. Ước tính 68 SV/giờ: ~5,4 nghìn ghi + ~7 nghìn đọc. Quy tắc: KHÔNG thêm vòng lặp / đăng ký nghe mới nếu chưa tính ra hạn mức.

## Quyết định kĩ thuật cần nhớ
- Điểm TX: `TK.diem[i][j]` = `diemCuoi(b)` (đã là lần cao nhất); chỉ bài đã đóng (`bg > dongLuc`); thiếu bài mặc định tính 0 (người dùng CHƯA chốt cách xử lý, file xuất có cả hai cột).
- Chuyên cần: `ddTongHop()` dùng biến toàn cục `DD`; `ddCongChuyenCan` tạm đặt `DD`, tính, rồi khôi phục. Dữ liệu là điểm danh ĐÃ LƯU (tự điền "có mặt" khi nộp bài kiểm tra chỉ chạy khi GV mở màn Điểm danh → nhắc mở một lần trước khi xuất).
- Chia ca: mỗi ca là một `deGiao` (cùng `nhomCa`); `trongBai(d, u)` lọc SV theo `d.sv` ở mọi nơi (bảng điểm, sổ điểm, thống kê, theo dõi, danh sách SV).
- SV có email thật khác dạng `<mã>@<tên miền>` (không nhận được thư đặt lại mật khẩu): xóa hồ sơ (🗑), xóa dòng ở Firebase → Authentication, tạo lại bằng email thật ở "＋ 1 SV theo mã" (gõ nguyên email); dữ liệu cũ của tài khoản cũ không chuyển sang.
- Giờ nhập bằng `datetime-local` trên Android dễ nhầm SÁNG/CHIỀU; bài đóng quá 5 phút thì máy chủ từ chối mọi lệnh nộp.
- Service worker lấy mạng trước, không tự tải lại trang → đẩy bản mới giữa giờ thi không làm đơ máy em đang làm.

## Việc còn mở
- Người dùng chưa chốt: bài thiếu tính 0 hay chia số bài có; có bỏ Bài ôn tập / thi thử giữa kì khỏi TX không.
- Có thể làm: nút "mở khóa hàng loạt" cho em bị thu bài trong khoảng sự cố; trần điểm cộng chuyên cần; thu hết bài còn lại sau khi tất cả đã gửi.
- Đo lại hạn mức bằng Firebase → Usage trong giờ thi thật lần tới (con số ở trên là ước tính, chưa thử với 68 máy).
