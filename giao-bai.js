/* =========================================================
   GIAO BÀI CHO LỚP + LÀM BÀI CÓ CHỐNG GIAN LẬN
   Firestore:
     deGiao/{id}  = { ten, lop, gvUid, gvTen, cau:[id], phut, moLuc, dongLuc, soLanRoi, taoLuc }
     baiNop/{deGiaoId_uid} = { deGiaoId, uid, hoTen, maHS, lop, cau:[{id,thuTu}], chon, batDau, capNhat,
                               phien, roi:[{luc,giay}], daNop, nopLuc, lyDo, dung, diem }
   Chống gian lận: (1) phát hiện rời app, quá số lần thì tự nộp; (2) hình mờ tên + mã HS;
   (3) mỗi HS một thứ tự câu và phương án; (4) chặn bôi đen, sao chép; (5) toàn màn hình;
   (6) một bài chỉ làm trên một máy tại một thời điểm.
   ========================================================= */
const BAN_APP = "v229";   // tăng cùng PHIEN_BAN trong sw.js
const laGVtk = () => ["gv", "qtv"].includes(tk.hoSo?.vaiTro) && !tk.hoSo?.khoa;
const laHStk = () => tk.hoSo?.vaiTro === "hs" && !tk.hoSo?.khoa;
const gioVN = ms => new Date(ms).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
const diemVN = x => String(x).replace(".", ",");
// Mã đề của một sinh viên: bài đã mở thì đọc từ bài làm; chưa mở thì tính trước (SV nhận mã theo hash(uid + id đề), nên GV biết sẵn)
const maDeCua = (d, id, uid) => { if (!(d.maDe?.length > 1)) return null; const m = d.maSV?.[uid] && d.maDe.find(x => x.ma === d.maSV[uid]); return m || d.maDe[hatTu(uid + id) % d.maDe.length]; };   // mã GV đã xếp (cân bằng) hoặc hash như cũ
const maDeSV = (d, id, uid, b) => b?.maDe || maDeCua(d, id, uid)?.ma || "";
// Xếp mã đề CÂN BẰNG: số SV mỗi mã chênh nhau tối đa 1. daCo = {uid: mã} những em đã có mã (đã bắt đầu làm) giữ nguyên
function canBangMa(uids, dsMa, daCo = {}) {
  const dem = Object.fromEntries(dsMa.map(m => [m, 0])); Object.values(daCo).forEach(m => { if (m in dem) dem[m]++; });
  const kq = {}, chua = uids.filter(u => !daCo[u]).map(u => [Math.random(), u]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  chua.forEach(u => { const min = Math.min(...dsMa.map(m => dem[m])), ung = dsMa.filter(m => dem[m] === min), m = ung[Math.floor(Math.random() * ung.length)]; kq[u] = m; dem[m]++; });
  return { ...daCo, ...kq };
}
// Thêm (hoặc chuyển) một sinh viên vào ca của bài đã giao; xếp luôn vào mã đề đang ít người nhất
async function themSvVaoCa(id, uid) {
  const { d, dong, hsLop, caKhac } = bangDiemHienTai; const u = hsLop.find(x => x.uid === uid); if (!u || !d.sv) return;
  const ca = caKhac.find(c => c.sv?.includes(uid));
  try {
    if (ca) {
      const da = await fbDb.collection("baiNop").doc(`${ca.id}_${uid}`).get();
      const coBai = da.exists;
      if (!confirm(`Chuyển ${u.hoTen} từ Ca ${ca.ca} sang Ca ${d.ca}?${coBai ? `\n\nEm đã có bài làm ở Ca ${ca.ca}${thamGiaBai(da.data()) ? " (đã trả lời " + (da.data().chon || []).filter(x => x !== null).length + " câu)" : ""}: bài đó sẽ bị XÓA hẳn, không khôi phục được.` : ""}`)) return;
      if (coBai) await fbDb.collection("baiNop").doc(`${ca.id}_${uid}`).delete();
      await fbDb.collection("deGiao").doc(ca.id).update({ sv: firebase.firestore.FieldValue.arrayRemove(uid), [`maSV.${uid}`]: firebase.firestore.FieldValue.delete() });
    } else if (!confirm(`Thêm ${u.hoTen} vào Ca ${d.ca}?`)) return;
    const moi = { sv: firebase.firestore.FieldValue.arrayUnion(uid) };
    if (d.maDe?.length > 1) {
      const dem = Object.fromEntries(d.maDe.map(m => [m.ma, 0])); dong.forEach(({ u: x, b }) => { const m = maDeSV(d, id, x.uid, b); if (m in dem) dem[m]++; });
      const min = Math.min(...Object.values(dem)), ung = Object.keys(dem).filter(m => dem[m] === min);
      moi[`maSV.${uid}`] = ung[Math.floor(Math.random() * ung.length)];
    }
    await fbDb.collection("deGiao").doc(id).update(moi);
    ghiNhatKy("them-sv-ca", `${u.hoTen} → Ca ${d.ca}`, d.ten); hienManHinh();
  } catch (e) { alert(loiTk(e)); }
}
async function canBangMaDe(id) {
  const { d, dong } = bangDiemHienTai; if (!(d.maDe?.length > 1)) return;
  const daCo = {}; dong.forEach(({ u, b }) => { if (b?.maDe) daCo[u.uid] = b.maDe; });
  const moi = canBangMa(dong.map(x => x.u.uid), d.maDe.map(m => m.ma), daCo), con = dong.filter(x => !x.b).length;
  if (!confirm(`Xếp lại mã đề cho cân bằng?\n• ${Object.keys(daCo).length} em đã bắt đầu làm: giữ nguyên mã.\n• ${con} em chưa vào bài: được xếp lại để số lượng các mã chênh nhau tối đa 1.`)) return;
  try { await fbDb.collection("deGiao").doc(id).update({ maSV: moi }); ghiNhatKy("can-bang-ma", `${con} em`, d.ten); hienManHinh(); } catch (e) { alert(loiTk(e)); }
}
const hatTu = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
const dangGiao = () => baiLam && baiLam.giao && !baiLam.ketThuc;
const giamSat = () => dangGiao() && baiLam.giao.chongGianLan !== false;   // chỉ bài có bật chống gian lận
const dinhDangGio = ms => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

/* ================= GIÁO VIÊN ================= */

// Nút "Giao cho lớp" trên màn xem đề
const veDeGoc = MAN_HINH["/de"].ve;
MAN_HINH["/de"].ve = () => {
  const h = veDeGoc();
  return laGVtk() ? h.replace(`<button class="btn phu" onclick="inDe()">`, `<a class="btn" href="#/giao-de?id=${deDangXem()?.id}${sessionStorage.getItem("giao-cho-lop") ? "&lop=" + sessionStorage.getItem("giao-cho-lop") : ""}">📤 Giao cho lớp</a><button class="btn phu" onclick="inDe()">`) : h;
};

// Giao bài cho lớp học phần: bài kiểm tra (bấm giờ, chống gian lận, 1 lần) hoặc bài tập về nhà (làm lại, xem đáp án ngay)
const giaoTam = { loai: "kiem-tra" };
MAN_HINH["/giao-de"] = {
  tieuDe: "Giao bài cho lớp",
  manHinhCon: true,
  ve: () => {
    if (!laGVtk()) return `<div class="trong">Đăng nhập tài khoản giáo viên để giao bài.<br><br><a class="btn" href="#/tai-khoan">Đăng nhập</a></div>`;
    const ts = thamSoHash(), lopChon = ts.get("lop") || "", de = timDe(ts.get("id"));
    if (!de) {   // chưa chọn đề: chọn trong các đề đã lưu hoặc tạo mới
      const ds = dsDe();
      return `<div class="the-trang"><b>Chọn đề để giao</b><p class="ghi-chu">Đề đã tạo trên máy này. Muốn đề mới thì bấm “Tạo đề mới”, tạo xong bấm “📤 Giao cho lớp”.</p>
        <button class="btn" onclick="sessionStorage.setItem('giao-cho-lop','${lopChon}');location.hash='#/tao-de'">＋ Tạo đề mới</button></div>
        ${ds.length ? `<div class="list">${ds.map(d => dongDanhSach(`#/giao-de?id=${d.id}${lopChon ? "&lop=" + lopChon : ""}`, "📄", coDau(d.ten), `${d.cau.length} câu · ${d.phut} phút · ${new Date(d.ngay).toLocaleDateString("vi-VN")}`)).join("")}</div>` : `<div class="trong">Chưa có đề nào được lưu.</div>`}`;
    }
    const bayGio = Date.now(), bt = giaoTam.loai === "bai-tap";
    return `<div class="the-trang form-tk">
      <p><b>${coDau(de.ten)}</b> · ${de.cau.length} câu${de.ma.length > 1 ? ` · <b>${de.ma.length} mã đề</b>: mỗi sinh viên nhận ngẫu nhiên một mã (câu khác cùng dạng), thứ tự xáo riêng từng em` : ""}</p>
      <div class="phan-doan hai">${[["kiem-tra", "📝 Bài kiểm tra", "bấm giờ · 1 lần"], ["bai-tap", "📚 Bài tập về nhà", "làm lại · xem đáp án"]].map(([k, t, m]) =>
        `<button class="${giaoTam.loai === k ? "chon" : ""}" onclick="giaoTam.loai='${k}';hienManHinh()"><b>${t}</b><small>${m}</small></button>`).join("")}</div>
      <label>Tên bài giao<input id="gd-ten" value="${coDau((bt ? "Bài tập: " : "") + de.ten)}"></label>
      <label>Lớp học phần<select id="gd-lop" data-chon="${lopChon}" onchange="taiDsCa(this.value)"><option>Đang tải…</option></select></label>
      <label><span id="gd-mo-nhan">Mở lúc</span><input type="datetime-local" id="gd-mo" value="${dinhDangGio(bayGio)}" oninput="if(GCA.bat)veChiaCa()"></label>
      <label><span id="gd-dong-nhan">${bt ? "Hạn nộp" : "Hệ thống tự đóng bài lúc"}</span><input type="datetime-local" id="gd-dong" value="${dinhDangGio(bayGio + (bt ? 7 * 24 : 24) * 3600000)}" oninput="goiYGioGiao();if(GCA.bat)veChiaCa()"></label>
      <label>Thời gian mỗi lần làm (phút${bt ? ", 0 = không bấm giờ" : ""})<input type="number" id="gd-phut" min="0" max="240" value="${bt ? 0 : de.phut}" oninput="goiYGioGiao()"></label>
      <p class="ghi-chu" id="gd-goi-y-gio"></p>
      ${bt ? "" : `<details class="tuy-chon" id="gd-ca-box" ${GCA.bat ? "open" : ""}><summary>👥 Chia ca thi ${GCA.bat ? "(đang bật)" : "(tùy chọn)"}</summary>
        <label class="dong-bat"><input type="checkbox" id="gd-ca-bat" ${GCA.bat ? "checked" : ""} onchange="GCA.bat=this.checked;if(this.checked)GCA.khoiTao();veChiaCa();document.querySelector('#gd-ca-box summary').textContent='👥 Chia ca thi '+(this.checked?'(đang bật)':'(tùy chọn)')"><span>Chia lớp thành 2 ca thi: mỗi ca mở bài cho một nhóm sinh viên, giờ mở / đóng riêng</span></label>
        <div id="gd-ca"></div></details>`}
      ${(() => { const ids = de.ma.length > 1 ? [...cauCuaMa(de, de.ma[0])] : de.cau, dx = deXuatDiem(ids);
        return `<details class="tuy-chon" ontoggle="capNhatTongDiem()"><summary>🎯 Chia điểm từng câu (tổng <b id="gd-diem-tong">10</b>)</summary>
          <p class="ghi-chu">Máy đề xuất: nhận biết : thông hiểu : vận dụng = 1 : 1,5 : 2; câu vận dụng cao chỉ chiếm đoạn cuối thang điểm (khoảng 8,5–10) — đề dễ ít điểm hơn (≈ 0,8), đề khó nhiều hơn (tối đa 1,5). Thầy cô sửa số ở từng câu nếu muốn; điểm bài luôn quy về thang 10 theo tỉ lệ điểm các câu. Đề nhiều mã: điểm theo vị trí câu, các mã dùng chung.</p>
          <div class="nut-hang trai"><button class="btn nho phu" type="button" onclick="datLaiDiem('xuat')">Đề xuất theo mức độ</button><button class="btn nho phu" type="button" onclick="datLaiDiem('deu')">Chia đều</button></div>
          <div class="luoi-diem">${ids.map((id, i) => `<label><span>Câu ${i + 1} · ${TAT_MUC[CAU_THEO_ID[id]?.mucDo] || ""}</span><input type="number" step="0.05" min="0" class="gd-diem" value="${String(dx[i]).replace(",", ".")}" oninput="capNhatTongDiem()"></label>`).join("")}</div></details>`; })()}
      <div class="the-con"><b>Đáp án cho sinh viên</b>
        <label>Mở đáp số (A/B/C/D)<select id="gd-hienda" onchange="document.getElementById('o-da-luc').hidden=this.value!=='hen-gio'">
          ${bt ? `<option value="sau-nop" selected>Ngay sau khi nộp</option>` : ""}<option value="sau-han" ${bt ? "" : "selected"}>Sau ${bt ? "hạn nộp" : "khi đóng đề"}</option><option value="hen-gio">Hẹn ngày giờ…</option></select></label>
        <label id="o-da-luc" hidden>Mở đáp án lúc<input type="datetime-local" id="gd-da-luc" value="${dinhDangGio(bayGio + (bt ? 7 * 24 + 1 : 25) * 3600000)}"></label>
        <label>Lời giải chi tiết<select id="gd-lg"><option value="khong" selected>Chưa hiện (chỉ đáp số)</option><option value="cung">Hiện cùng đáp án</option></select></label>
        <p class="ghi-chu">Sau này mở / ẩn lời giải, mở đáp án sớm hơn: vào Bảng điểm của bài.</p></div>
      ${bt ? `<label>Số lần được làm<select id="gd-solan"><option value="1">1 lần</option><option value="2">2 lần</option><option value="3" selected>3 lần</option><option value="0">Không giới hạn</option></select></label>
        <label class="dong-bat"><input type="checkbox" id="gd-cgl" checked><span>Khóa khi làm bài: sinh viên chỉ thao tác ở màn làm bài (không mở được lí thuyết, tra cứu, kho câu hỏi), toàn màn hình, cảnh báo rời app</span></label>
        <p class="ghi-chu">Điểm tính theo lần làm cuối. Mỗi lần làm lại, câu và phương án được xáo lại.</p>`
      : `<label>Số lần rời app làm khóa bài (rời đủ số này thì bài bị khóa và tự nộp; các lần trước chỉ cảnh báo)<input type="number" id="gd-roi" min="0" max="20" value="3"></label>
        <p class="ghi-chu">Mỗi sinh viên nhận thứ tự câu và phương án khác nhau.</p>`}
      <p class="loi-tk" id="tk-loi"></p>
      <button class="btn full" onclick="luuGiaoDe('${de.id}')">📤 Giao ${bt ? "bài tập" : "bài kiểm tra"}</button></div>`;
  },
  sauKhiVe: async () => {
    const o = document.getElementById("gd-lop"); if (!o) return;
    goiYGioGiao();
    try {
      const ds = (await fbDb.collection("lop").get()).docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(l => tk.hoSo.vaiTro === "qtv" || (l.gv || []).includes(tk.user.uid)).sort((a, b) => a.ten.localeCompare(b.ten, "vi"));
      o.innerHTML = ds.length ? ds.map(l => `<option value="${l.id}" ${o.dataset.chon === l.id ? "selected" : ""}>${hoa(l.ten)}</option>`).join("") : `<option value="">Chưa có lớp học phần (tạo ở Tài khoản → Lớp học phần)</option>`;
      if (o.value) taiDsCa(o.value); veChiaCa();
    } catch (e) { o.innerHTML = `<option value="">${loiTk(e)}</option>`; }
  },
};

/* ---------- Chia ca thi: mỗi ca là MỘT bài giao riêng (cùng đề), deGiao.sv = SV thuộc ca, giờ mở / đóng riêng ---------- */
const khoaAZ = u => [(u.hoTen || "").trim().split(/\s+/).pop(), u.hoTen || ""];
const sapAZ = (a, b) => (a.stt ?? 1e6) - (b.stt ?? 1e6) || khoaAZ(a)[0].localeCompare(khoaAZ(b)[0], "vi") || khoaAZ(a)[1].localeCompare(khoaAZ(b)[1], "vi");
const GCA = { bat: false, lop: "", ds: [], n1: 0, khoiTao() {
  const mo = new Date(document.getElementById("gd-mo")?.value).getTime(), dong = new Date(document.getElementById("gd-dong")?.value).getTime();
  this.mo2 = this.mo2 || dinhDangGio((mo || Date.now()) + 3 * 3600000); this.dong2 = this.dong2 || dinhDangGio((dong || Date.now() + 86400000) + 3 * 3600000);
  if (!this.n1) this.n1 = Math.ceil(this.ds.length / 2);
  this.chiaTheoStt(this.n1);
}, chiaTheoStt(n) { this.n1 = Math.max(0, Math.min(this.ds.length, n)); [...this.ds].sort(sapAZ).forEach((u, i) => (u.ca = i < this.n1 ? 1 : 2)); } };
async function taiDsCa(lopId) {
  if (!lopId || GCA.lop === lopId) return; GCA.lop = lopId; GCA.ds = [];
  try {
    const [hs, lo] = await Promise.all([fbDb.collection("nguoiDung").where("lopHoc", "array-contains", lopId).get(), fbDb.collection("lop").doc(lopId).get()]);
    const tt = lo.data()?.danhSach || {};
    GCA.ds = hs.docs.map(x => ({ uid: x.id, ...x.data() })).filter(u => u.vaiTro === "hs" || !u.vaiTro).map(u => ({ uid: u.uid, hoTen: u.hoTen || "", maHS: u.maHS || "", stt: tt[u.uid]?.s, ca: 1 }));
    GCA.n1 = Math.ceil(GCA.ds.length / 2); GCA.chiaTheoStt(GCA.n1);
    veChiaCa();
  } catch (e) { const o = document.getElementById("gd-ca"); if (o) o.innerHTML = `<p class="loi-tk">${loiTk(e)}</p>`; }
}
function veChiaCa() {
  const o = document.getElementById("gd-ca"); if (!o) return;
  const nm = document.getElementById("gd-mo-nhan"), nd = document.getElementById("gd-dong-nhan");   // bật chia ca: hai ô giờ ở trên là giờ của Ca 1
  if (nm) nm.textContent = GCA.bat ? "Ca 1 · Mở lúc" : "Mở lúc"; if (nd) nd.textContent = GCA.bat ? "Ca 1 · Hệ thống tự đóng bài lúc" : "Hệ thống tự đóng bài lúc";
  if (!GCA.bat) { o.innerHTML = `<p class="ghi-chu">Bật để chia ${GCA.ds.length || "các"} sinh viên của lớp thành 2 ca thi.</p>`; return; }
  const ds = [...GCA.ds].sort(sapAZ), c1 = ds.filter(u => u.ca === 1), c2 = ds.filter(u => u.ca === 2);
  const dong = (u, k) => `<div class="ca-dong"><span class="stt-sv">${u.stt ?? "·"}</span><div class="giua"><b>${hoa(u.hoTen)}</b><small>${hoa(u.maHS)}</small></div><button type="button" class="chip-nhanh" onclick="doiCa('${u.uid}')">→ Ca ${k === 1 ? 2 : 1}</button></div>`;
  const gio = id => { const t = new Date(document.getElementById(id)?.value).getTime(); return t ? gioVN(t) : "—"; };
  const dongCuoi = Math.max(new Date(document.getElementById("gd-dong")?.value).getTime() || 0, new Date(GCA.dong2).getTime() || 0);
  o.innerHTML = `<div class="ca-tom"><b>Tóm tắt giờ</b><span>Ca 1 (${GCA.ds.filter(u => u.ca === 1).length} SV): ${gio("gd-mo")} → ${gio("gd-dong")}</span><span>Ca 2 (${GCA.ds.filter(u => u.ca === 2).length} SV): ${gioVN(new Date(GCA.mo2).getTime())} → ${gioVN(new Date(GCA.dong2).getTime())}</span><span>Đáp án mở sau: ${dongCuoi ? gioVN(dongCuoi) : "—"} (khi cả hai ca đã đóng)</span></div>
    <div class="ca-chia"><label>Ca 1 gồm <input type="number" min="0" max="${GCA.ds.length}" value="${GCA.n1}" id="gd-ca-n1" onchange="GCA.chiaTheoStt(+this.value);veChiaCa()"> sinh viên đầu theo STT</label>
      <button type="button" class="chip-nhanh bat" onclick="GCA.chiaTheoStt(+document.getElementById('gd-ca-n1').value);veChiaCa()">↻ Chia lại theo STT</button></div>
    <div class="the-con"><b>Ca 2</b><label>Mở lúc<input type="datetime-local" id="gd-mo2" value="${GCA.mo2}" onchange="GCA.mo2=this.value"></label><label>Đóng lúc<input type="datetime-local" id="gd-dong2" value="${GCA.dong2}" onchange="GCA.dong2=this.value"></label>
      <p class="ghi-chu">Giờ của Ca 1 là hai ô “Ca 1 · Mở lúc / Đóng” ở phía trên. Thời gian làm bài (phút) dùng chung cho cả hai ca.</p></div>
    <details open><summary><b>Ca 1</b> · ${c1.length} sinh viên (A→Z)</summary>${c1.map(u => dong(u, 1)).join("") || '<p class="ghi-chu">Trống</p>'}</details>
    <details open><summary><b>Ca 2</b> · ${c2.length} sinh viên (A→Z)</summary>${c2.map(u => dong(u, 2)).join("") || '<p class="ghi-chu">Trống</p>'}</details>`;
}
function doiCa(uid) { const u = GCA.ds.find(x => x.uid === uid); if (u) { u.ca = u.ca === 1 ? 2 : 1; GCA.n1 = GCA.ds.filter(x => x.ca === 1).length; } veChiaCa(); }
const layDiemForm = () => [...document.querySelectorAll(".gd-diem")].map(o => Math.max(0, Number(o.value) || 0));
function capNhatTongDiem() { const o = document.getElementById("gd-diem-tong"); if (o) o.textContent = diemVN(Math.round(layDiemForm().reduce((a, b) => a + b, 0) * 100) / 100); }
function datLaiDiem(kieu) {
  const os = [...document.querySelectorAll(".gd-diem")], de = timDe(thamSoHash().get("id")); if (!os.length || !de) return;
  const ids = de.ma.length > 1 ? [...cauCuaMa(de, de.ma[0])] : de.cau, dx = kieu === "deu" ? ids.map(() => Math.round(1000 / ids.length) / 100) : deXuatDiem(ids);
  os.forEach((o, i) => (o.value = dx[i])); capNhatTongDiem();
}
async function luuGiaoDe(idDe) {
  const de = timDe(idDe), g = id => document.getElementById(id)?.value ?? "", loi = document.getElementById("tk-loi");
  const bt = giaoTam.loai === "bai-tap";
  const moLuc = new Date(g("gd-mo")).getTime(), dongLuc = new Date(g("gd-dong")).getTime(), phut = Number(g("gd-phut")) || 0, lop = g("gd-lop");
  if (!lop) { loi.textContent = "Chọn lớp học phần."; return; }
  if (!(dongLuc > moLuc)) { loi.textContent = "Giờ đóng / hạn nộp phải sau giờ mở."; return; }
  if (!bt && !(phut >= 5)) { loi.textContent = "Bài kiểm tra: thời gian làm tối thiểu 5 phút."; return; }
  const diemForm = layDiemForm();
  if (diemForm.length && !(diemForm.reduce((a, b) => a + b, 0) > 0)) { loi.textContent = "Tổng điểm các câu phải lớn hơn 0."; return; }
  loi.textContent = "Đang giao…";
  try {
    const maDe = de.ma.length > 1 ? de.ma.map(m => ({ ma: m.ma, cau: [...cauCuaMa(de, m)] })) : null;
    const cau = moiCauDe(de).map(id => CAU_THEO_ID[id]).filter(Boolean);   // mọi câu của mọi mã
    const cauMau = (maDe ? maDe[0].cau : de.cau);
    const noiDung = cau.map(c => ({ id: c.id, chuong: c.chuong, dang: c.dang || "", mucDo: c.mucDo, de: c.de, phuongAn: c.phuongAn, ...(c.chum ? { chum: c.chum, dan: c.dan || "" } : {}), ...(c.bang ? { bang: c.bang } : {}) }));
    const lo = fbDb.batch();
    const lopTen = document.getElementById("gd-lop").selectedOptions[0]?.textContent || "";
    const chiaCa = !bt && GCA.bat && GCA.lop === lop;
    let dsCa = [{ k: 0, moLuc, dongLuc, sv: null }];
    if (chiaCa) {
      const mo2 = new Date(g("gd-mo2")).getTime(), dong2 = new Date(g("gd-dong2")).getTime(), c1 = GCA.ds.filter(u => u.ca === 1).map(u => u.uid), c2 = GCA.ds.filter(u => u.ca === 2).map(u => u.uid);
      if (!c1.length || !c2.length) { loi.textContent = "Mỗi ca cần ít nhất 1 sinh viên."; return; }
      if (!(dong2 > mo2)) { loi.textContent = "Ca 2: giờ đóng phải sau giờ mở."; return; }
      dsCa = [{ k: 1, moLuc, dongLuc, sv: c1 }, { k: 2, moLuc: mo2, dongLuc: dong2, sv: c2 }];
    }
    const hienDapAn = g("gd-hienda"), hienLoiGiai = g("gd-lg"), dongCuoi = Math.max(...dsCa.map(c => c.dongLuc));
    const dapAnLuc = hienDapAn === "hen-gio" ? new Date(g("gd-da-luc")).getTime() : dongCuoi;
    if (hienDapAn === "hen-gio" && !(dapAnLuc > Math.min(...dsCa.map(c => c.moLuc)))) { loi.textContent = "Giờ mở đáp án phải sau giờ mở bài."; return; }
    if (chiaCa && hienDapAn === "hen-gio" && dapAnLuc < dongCuoi && !confirm("Đáp án mở trước khi ca cuối đóng bài: sinh viên ca đầu có thể chia sẻ đáp án cho ca sau. Vẫn giao?")) return;
    const kieu = { hienDapAn, dapAnLuc, hienLoiGiai, ...(bt ? { loai: "bai-tap", soLanLam: Number(g("gd-solan")), chongGianLan: document.getElementById("gd-cgl").checked, soLanRoi: 3 }
      : { loai: "kiem-tra", soLanLam: 1, chongGianLan: true, soLanRoi: Math.max(0, Number(g("gd-roi")) || 0) }) };
    const diemCau = {}; (maDe ? maDe.map(m => m.cau) : [de.cau]).forEach(cs => cs.forEach((cid, i) => { if (diemForm[i] != null) diemCau[cid] = diemForm[i]; }));
    const tenGoc = g("gd-ten").trim() || de.ten, nhom = Date.now();
    let dsLop = null; if (maDe && !chiaCa) { try { dsLop = (await fbDb.collection("nguoiDung").where("lopHoc", "array-contains", lop).get()).docs.filter(x => (x.data().vaiTro || "hs") === "hs").map(x => x.id); } catch {} }
    for (const c of dsCa) {
      const ref = fbDb.collection("deGiao").doc();
      lo.set(ref, { ten: c.k ? `${tenGoc} – Ca ${c.k}` : tenGoc, lop, lopTen, gvUid: tk.user.uid, gvTen: tk.hoSo.hoTen,
        cau: cauMau, ...(maDe ? { maDe } : {}), noiDung, phut, moLuc: c.moLuc, dongLuc: c.dongLuc, ...kieu, ...(c.sv ? { sv: c.sv, ca: c.k, nhomCa: nhom } : {}), ...(maDe && (c.sv || dsLop?.length) ? { maSV: canBangMa(c.sv || dsLop, maDe.map(m => m.ma)) } : {}), taoLuc: Date.now() });
      // Đáp số để riêng (SV đọc sau dapAnLuc, hoặc ngay sau khi nộp nếu "sau-nop"); lời giải để riêng nữa, GV bật / tắt; điểm theo vị trí câu, các mã đề dùng chung
      lo.set(fbDb.collection("dapAnDe").doc(ref.id), { lop, dongLuc: c.dongLuc, dapAnLuc, hienDapAn, gvUid: tk.user.uid, diemCau,
        cau: Object.fromEntries(cau.map(c2 => [c2.id, { dapAn: c2.dapAn }])) });
      lo.set(fbDb.collection("loiGiaiDe").doc(ref.id), { lop, mo: hienLoiGiai === "cung", gvUid: tk.user.uid,
        cau: Object.fromEntries(cau.map(c2 => [c2.id, c2.loiGiai || ""])) });
    }
    await lo.commit();
    try { const dsL = dsDe(), i = dsL.findIndex(x => x.id === idDe); if (i >= 0) { (dsL[i].giao ||= []).push({ luc: Date.now(), lop: lopTen, loai: bt ? "bai-tap" : "kiem-tra" }); ghiDsDe(dsL); } } catch {}   // nhớ đề này đã giao cho lớp nào (hiện ở ngân hàng đề)
    ghiNhatKy("giao-de", `${bt ? "bài tập" : "kiểm tra"}, ${cau.length} câu, mở ${gioVN(moLuc)} đóng ${gioVN(dongLuc)}`, `${document.getElementById("gd-ten")?.value.trim() || de.ten} · lớp ${lopTen}`);
    sessionStorage.removeItem("giao-cho-lop"); GCA.bat = false; GCA.lop = ""; batCanhBaoGV();   // bài mới giao: bắt đầu nghe ngay
    alert(chiaCa ? `Đã giao bài kiểm tra cho lớp ${lopTen}, chia 2 ca: Ca 1 (${dsCa[0].sv.length} SV), Ca 2 (${dsCa[1].sv.length} SV).` : `Đã giao ${bt ? "bài tập" : "bài kiểm tra"} cho lớp ${lopTen}.`); location.hash = `#/lop?id=${lop}`;
  } catch (e) { loi.textContent = loiTk(e); }
}

MAN_HINH["/da-giao"] = {
  tieuDe: "Bài đã giao",
  manHinhCon: true,
  ve: () => laGVtk() ? `<p class="ghi-chu">Tạo đề ở mục Tạo đề, mở đề rồi bấm "📤 Giao cho lớp".</p><div id="vung-gd"><div class="trong">Đang tải…</div></div>`
    : `<div class="trong">Chỉ giáo viên mới xem được mục này.</div>`,
  sauKhiVe: async () => {
    const v = document.getElementById("vung-gd"); if (!v) return;
    try {
      let q = fbDb.collection("deGiao");
      if (tk.hoSo.vaiTro !== "qtv") q = q.where("gvUid", "==", tk.user.uid);
      const ds = (await q.get()).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.moLuc - a.moLuc);
      const bg = Date.now();
      v.innerHTML = ds.map(d => `<a class="the-trang dong-tk lien-ket" href="#/bang-diem?id=${d.id}">
        <div><span class="nhan-loai ${d.loai === "bai-tap" ? "bt" : "kt"}">${d.loai === "bai-tap" ? "📚" : "📝"}</span> <b>${hoa(d.ten)}</b> <span class="nhan-vt">${bg < d.moLuc ? "Chưa mở" : bg > d.dongLuc ? "Đã đóng" : "Đang mở"}</span>
        <small>Lớp ${hoa(d.lopTen || d.lop)} · ${d.cau.length} câu · ${d.phut} phút${tk.hoSo.vaiTro === "qtv" ? " · GV " + hoa(d.gvTen) : ""}</small>
        <small>${gioVN(d.moLuc)} → ${gioVN(d.dongLuc)}</small></div></a>`).join("") || `<div class="trong">Chưa giao bài nào.</div>`;
    } catch (e) { v.innerHTML = `<div class="trong">${loiTk(e)}</div>`; }
  },
};

// Điểm từng câu của bài giao (dapAnDe.diemCau, nạp trong taiDapAn); bài cũ chưa chia điểm thì mọi câu bằng nhau
const DIEM_DE = {};
// Bài tập làm nhiều lần: lấy lần có điểm cao nhất (các lần trước lưu cau/chon trong lichSu); bài kiểm tra chỉ có 1 lần
const chamBai = b => [b, ...(b.lichSu || []).filter(l => l.cau && l.chon)]
  .map(l => chamLan(b.deGiaoId, l)).reduce((a, x) => x.diem > a.diem ? x : a);
const chamLan = (deGiaoId, b) => {
  const dm = DIEM_DE[deGiaoId] || {}, ds = b.cau || [], p = c => dm[c.id] ?? 1;
  let tong = 0, dat = 0, dung = 0;
  ds.forEach((c, i) => { const x = p(c); tong += x; if (b.chon[i] === dapAnDung(deGiaoId, c)) { dat += x; dung++; } });
  const deu = ds.every(c => p(c) === p(ds[0]));
  return { dung, diem: !ds.length || !tong ? 0 : deu ? Math.round(dung / ds.length * 100) / 10 : Math.round(dat / tong * 1000) / 100 };
};
// Điểm cuối cùng: điểm GV sửa > điểm đã chốt > điểm tính từ bài làm
const diemCuoi = b => b.diemSua ?? b.diemChot ?? chamBai(b).diem;
// “Có tham gia làm bài”: đã trả lời ít nhất 1 câu (hoặc GV đã chấm tay). Mở bài rồi không làm câu nào = coi như không tham gia, không tính vào TB / phân bố.
// Bài chia ca thi: deGiao.sv = [uid] những SV thuộc ca đó (không có sv = cả lớp)
const trongBai = (d, u) => !d.sv || d.sv.includes(u?.uid ?? u);
const thamGiaBai = b => !!b && (b.diemSua != null || (b.chon || []).some(x => x !== null));
let bangDiemHienTai = null;
MAN_HINH["/bang-diem"] = {
  tieuDe: "Bảng điểm",
  manHinhCon: true,
  ve: () => laGVtk() ? `<div id="vung-bd"><div class="trong">Đang tải…</div></div>` : `<div class="trong">Chỉ giáo viên mới xem được mục này.</div>`,
  sauKhiVe: async () => {
    const v = document.getElementById("vung-bd"); if (!v) return;
    try {
      const id = thamSoHash().get("id");
      const d = (await fbDb.collection("deGiao").doc(id).get()).data();
      await taiDapAn(d, id);
      const [hs, nop] = await Promise.all([
        fbDb.collection("nguoiDung").where("lopHoc", "array-contains", d.lop).get(),
        fbDb.collection("baiNop").where("deGiaoId", "==", id).get()]);
      const theoUid = Object.fromEntries(nop.docs.map(x => [x.data().uid, x.data()]));
      const hsLop = hs.docs.map(x => ({ uid: x.id, ...x.data() })).filter(u => (u.vaiTro || "hs") === "hs").sort((a, b) => a.hoTen.split(" ").pop().localeCompare(b.hoTen.split(" ").pop(), "vi"));
      let caKhac = []; if (d.sv && d.nhomCa) { try { caKhac = (await fbDb.collection("deGiao").where("nhomCa", "==", d.nhomCa).get()).docs.filter(x => x.id !== id).map(x => ({ id: x.id, ...x.data() })); } catch {} }
      const dong = hs.docs.map(x => ({ uid: x.id, ...x.data() })).sort((a, b) => a.hoTen.split(" ").pop().localeCompare(b.hoTen.split(" ").pop(), "vi")).filter(u => trongBai(d, u))
        .map(u => { const b = theoUid[u.uid]; return { u, b, ...(b ? { ...chamBai(b), diem: diemCuoi(b) } : {}) }; });
      bangDiemHienTai = { d, dong, id, hsLop, caKhac };
      const nhieuMa = d.maDe?.length > 1;
      const daNop = dong.filter(x => x.b?.daNop).length;
      const LY_DO = { "roi-app": "bị khóa: rời app đủ số lần", "het-gio": "hết giờ", "gv-thu": "giáo viên thu bài" };
      const quaHan = Date.now() > d.dongLuc;
      v.innerHTML = `<div class="the-trang"><b>${hoa(d.ten)}</b><small class="ghi-chu"> · Lớp ${hoa(d.lopTen || d.lop)}</small>
        <p class="ghi-chu">${gioVN(d.moLuc)} → ${gioVN(d.dongLuc)} · ${d.phut} phút · khóa khi rời app ${d.soLanRoi} lần<br>Đã nộp ${daNop}/${dong.length}${d.daChot ? ` · <b>đã chốt điểm ${gioVN(d.chotLuc)}</b>` : " · chưa chốt điểm"}</p>
        <p class="ghi-chu">Đáp án cho SV: ${d.hienDapAn === "sau-nop" ? "ngay sau khi nộp" : Date.now() > lucDapAn(d) ? "<b>đã mở</b>" : "mở lúc " + gioVN(lucDapAn(d))} · Lời giải chi tiết: <b>${d.hienLoiGiai === "cung" ? "đang hiện" : "đang ẩn"}</b></p>
        <div class="nut-hang trai">${d.hienDapAn !== "sau-nop" && Date.now() <= lucDapAn(d) ? `<button class="btn phu" onclick="moDapAnNgay('${id}')">🔓 Mở đáp án ngay</button>` : ""}
          <button class="btn phu" onclick="batLoiGiai('${id}', ${d.hienLoiGiai !== "cung"})">${d.hienLoiGiai === "cung" ? "🙈 Ẩn lời giải" : "📖 Mở lời giải chi tiết"}</button></div>
        <details class="tuy-chon"><summary>⏰ Giờ đóng bài: ${gioVN(d.dongLuc)}${quaHan ? " (đã đóng)" : ""}</summary>
          <p class="ghi-chu">Đến giờ đóng, hệ thống đóng bài của mọi sinh viên (đã làm hay chưa). Gia hạn hoặc đóng sớm tại đây.</p>
          <label>Giờ đóng mới<input type="datetime-local" id="gd-dong-moi" value="${dinhDangGio(Math.max(d.dongLuc, Date.now() + 30 * 60000))}"></label>
          <div class="nut-hang"><button class="btn phu" onclick="datGioDong('${id}', false)">Lưu giờ đóng</button>${quaHan ? "" : `<button class="btn phu" onclick="datGioDong('${id}', true)">⛔ Đóng bài ngay</button>`}</div></details>
        ${(() => { const ids = d.maDe?.length > 1 ? d.maDe[0].cau : d.cau, cu = DIEM_DE[id], dx = cu ? null : ids.map(() => 1);
          return `<details class="tuy-chon"><summary>🎯 Điểm từng câu${cu ? "" : " (đang chia đều)"}</summary>
          <p class="ghi-chu">Sửa số ở từng câu rồi bấm Lưu: điểm mọi bài sẽ tính lại theo tỉ lệ (quy về thang 10). ${d.daChot ? "<b>Đề đã chốt điểm — nhớ bấm “Chốt lại điểm” sau khi lưu.</b>" : ""}</p>
          <div class="nut-hang trai"><button class="btn nho phu" type="button" onclick="datLaiDiemBang('${id}')">Đề xuất theo mức độ</button></div>
          <div class="luoi-diem">${ids.map((cid, i) => `<label><span>Câu ${i + 1} · ${TAT_MUC[CAU_THEO_ID[cid]?.mucDo] || ""}</span><input type="number" step="0.05" min="0" class="bd-diem" value="${cu ? cu[cid] ?? 1 : 1}"></label>`).join("")}</div>
          <button class="btn full" onclick="luuDiemCau('${id}')">💾 Lưu điểm các câu</button></details>`; })()}
        <p class="ghi-chu">Bấm tên sinh viên để xem bài làm, sửa điểm.</p>
        <div class="nut-hang">${quaHan ? "" : `<a class="btn" href="#/theo-doi?id=${id}">👁 Theo dõi</a>`}<button class="btn" onclick="chotDiem('${id}')">🔒 ${d.daChot ? "Chốt lại điểm" : "Chốt điểm"}</button><button class="btn phu" onclick="xuatBangDiem()">⬇ Excel</button><a class="btn phu" href="#/so-diem?lop=${encodeURIComponent(d.lop)}">📒 Sổ điểm</a>
          <button class="btn phu" onclick="xoaGiaoDe('${id}')">🗑 Xóa bài</button></div></div>
        ${d.sv ? (() => { const ngoai = hsLop.filter(u => !d.sv.includes(u.uid)); return `<details class="the-trang"><summary><b>＋ Thêm sinh viên vào Ca ${d.ca || ""}</b> <small class="ghi-chu">${ngoai.length} em chưa thuộc ca này</small></summary>
          <p class="ghi-chu">Dùng khi có em mới thêm vào lớp, hoặc cần chuyển em từ ca khác sang. Nếu em đã có bài làm ở ca kia thì bài đó bị xóa khi chuyển.</p>
          ${ngoai.map(u => { const ca = caKhac.find(c => c.sv?.includes(u.uid)); return `<div class="ca-dong"><div class="giua"><b>${hoa(u.hoTen)}</b><small>${hoa(u.maHS || "")}${ca ? " · đang ở Ca " + (ca.ca || "khác") : " · chưa thuộc ca nào"}</small></div><button type="button" class="chip-nhanh bat" onclick="themSvVaoCa('${id}','${u.uid}')">＋ Thêm</button></div>`; }).join("") || `<p class="ghi-chu">Cả lớp đã nằm trong ca này.</p>`}</details>`; })() : ""}
        ${nhieuMa ? (() => { const nhom = {}; dong.forEach(({ u, b }) => (nhom[maDeSV(d, id, u.uid, b)] ||= []).push(u)); return `<details class="the-trang"><summary><b>Phân mã đề</b> <small class="ghi-chu">${d.maDe.map(m => `${hoa(m.ma)}: ${(nhom[m.ma] || []).length}`).join(" · ")}</small></summary>
          ${d.maDe.map(m => `<p class="ghi-chu"><b>Mã ${hoa(m.ma)}</b> (${(nhom[m.ma] || []).length} SV): ${(nhom[m.ma] || []).map(u => hoa(u.hoTen)).join(", ") || "—"}</p>`).join("")}<div class="nut-hang trai"><button class="chip-nhanh bat" onclick="canBangMaDe('${id}')">⚖️ Cân bằng số lượng các mã</button></div></details>`; })() : ""}
        <div class="the-trang bang-cuon"><table class="bang"><thead><tr><th>Học sinh</th>${nhieuMa ? "<th>Mã đề</th>" : ""}<th>Điểm</th><th>Rời app</th><th>Trạng thái</th></tr></thead><tbody>
        ${dong.map(({ u, b, dung, diem }) => `<tr class="${b?.roi?.length ? "co-roi" : ""}">
          <td>${b ? `<a class="ten-anh lien-ket" href="#/bai-lam?de=${id}&uid=${u.uid}">` : `<span class="ten-anh">`}${anhDaiDien(u, 28)}<span>${hoa(u.hoTen)}<small>${hoa(u.maHS || "")}${u.nganh ? " · " + hoa(u.nganh) : ""}</small></span>${b ? "</a>" : "</span>"}</td>
          ${nhieuMa ? `<td><b class="nhan-ma">${hoa(maDeSV(d, id, u.uid, b))}</b></td>` : ""}
          <td>${b?.daNop || (b && quaHan) ? `<b>${diemVN(diem)}</b><small>${dung}/${b.cau.length}${b.diemSua != null ? " · đã sửa" : ""}</small>` : "–"}</td>
          <td>${b ? `${b.roi?.length || 0} lần<small>${b.roi?.length ? b.roi.reduce((t, r) => t + r.giay, 0) + " giây" : ""}</small>` : "–"}</td>
          <td>${!b ? "Chưa làm" : b.daNop ? `Nộp ${gioVN(b.nopLuc)}${LY_DO[b.lyDo] ? `<small>${LY_DO[b.lyDo]}</small>` : ""}${!quaHan && d.loai !== "bai-tap" && (b.lyDo === "roi-app" || b.lyDo === "gv-thu") ? `<button class="btn nho phu" onclick="moKhoaBai('${id}','${u.uid}')">🔓 Mở khóa</button>` : ""}` : quaHan ? "Hết hạn, chưa bấm nộp<small>chấm theo bài đã làm</small>" : "Đang làm"}</td></tr>
          ${b?.roi?.length ? `<tr class="nhat-ki-roi"><td colspan="${nhieuMa ? 5 : 4}">${b.roi.map(moTaRoi).join("<br>")}</td></tr>` : ""}`).join("")}
        </tbody></table></div>`;
    } catch (e) { v.innerHTML = `<div class="trong">${loiTk(e)}</div>`; }
  },
};
function xuatBangDiem() {
  const { d, dong, id } = bangDiemHienTai, nhieuMa = d.maDe?.length > 1, o = s => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const hang = [["STT", "Họ tên", "Mã HS", ...(nhieuMa ? ["Mã đề"] : []), "Email", "Số câu đúng", "Tổng số câu", "Điểm", "Số lần rời app", "Tổng giây rời app", "Nộp lúc", "Ghi chú", "Chi tiết vi phạm", "Ghi chú điểm của GV"],
    ...dong.map(({ u, b, dung, diem }, i) => [i + 1, u.hoTen, u.maHS, ...(nhieuMa ? [maDeSV(d, id, u.uid, b)] : []), u.email, b?.daNop || (b && Date.now() > d.dongLuc) ? dung : "", b?.cau?.length || "", b?.daNop || (b && Date.now() > d.dongLuc) ? diemVN(diem) : "",
      b ? b.roi?.length || 0 : "", b ? (b.roi || []).reduce((t, r) => t + r.giay, 0) : "", b?.nopLuc ? new Date(b.nopLuc).toLocaleString("vi-VN") : "",
      !b ? "Chưa làm" : !b.daNop ? "Chưa nộp" : b.lyDo === "roi-app" ? "Tự nộp do rời app" : b.lyDo === "het-gio" ? "Hết giờ" : b.lyDo === "gv-thu" ? "GV thu bài" : "",
      (b?.roi || []).map(moTaRoi).join(" | "), b?.ghiChuDiem || ""])];
  const blob = new Blob(["﻿" + hang.map(h => h.map(o).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Bang diem - ${d.ten} - ${d.lopTen || d.lop}.csv`; a.click();
}
// Giải thích luật giờ ngay dưới ô nhập: giờ làm bài chỉ chạy khi SV bấm Làm bài; đến giờ đóng thì hệ thống đóng với mọi SV
function goiYGioGiao() {
  const o = document.getElementById("gd-goi-y-gio"); if (!o) return;
  const bt = giaoTam.loai === "bai-tap", dong = new Date(document.getElementById("gd-dong")?.value).getTime(), phut = Number(document.getElementById("gd-phut")?.value) || 0;
  o.innerHTML = (phut ? `⏱ Mỗi sinh viên có <b>${phut} phút</b>, đồng hồ chỉ bắt đầu chạy khi em bấm “Làm bài”. ` : `Không bấm giờ. `)
    + (dong ? `🔒 Đến <b>${gioVN(dong)}</b> hệ thống ${bt ? "ngừng nhận bài" : "tự đóng bài"} của <b>mọi</b> sinh viên, kể cả sinh viên chưa làm hay đang làm dở (bài đang làm được thu theo phần đã làm). Ai bấm vào muộn thì chỉ còn thời gian đến giờ đóng.` : "");
}
// GV đổi giờ đóng sau khi giao (gia hạn hoặc đóng sớm); "ngay" = đóng bài ngay lúc này
async function datGioDong(id, ngay) {
  const d = bangDiemHienTai?.d; if (!d) return;
  const moi = ngay ? Date.now() : new Date(document.getElementById("gd-dong-moi")?.value).getTime();
  if (!moi || isNaN(moi)) return alert("Chọn giờ đóng mới.");
  if (moi <= d.moLuc) return alert("Giờ đóng phải sau giờ mở bài.");
  if (!ngay && moi < Date.now() && !confirm(`⚠ Giờ đóng mới (${gioVN(moi)}) ĐÃ QUA so với bây giờ.\n\nBài sẽ đóng ngay: sinh viên đang làm dở hoặc chưa kịp bấm nộp (quá 5 phút sau giờ này) sẽ KHÔNG nộp được. Trên điện thoại hãy kiểm tra SÁNG / CHIỀU (AM / PM) của giờ vừa chọn.\n\nVẫn lưu giờ đã qua này?`)) return;
  if (!confirm(ngay ? "Đóng bài NGAY bây giờ? Sinh viên chưa làm sẽ không vào làm được nữa; bài đang làm dở được thu theo phần đã làm." : `Đổi giờ đóng bài thành ${gioVN(moi)}?`)) return;
  const dapCu = d.dapAnLuc ?? d.dongLuc, capDA = d.hienDapAn !== "sau-nop", dapMoi = !capDA ? dapCu : (dapCu === d.dongLuc || dapCu < moi ? moi : dapCu);
  const lo = fbDb.batch();
  lo.update(fbDb.collection("deGiao").doc(id), { dongLuc: moi, ...(capDA ? { dapAnLuc: dapMoi } : {}) });
  lo.update(fbDb.collection("dapAnDe").doc(id), { dongLuc: moi, ...(capDA ? { dapAnLuc: dapMoi } : {}) });
  try { await lo.commit(); ghiNhatKy("gia-han", `${gioVN(d.dongLuc)} → ${gioVN(moi)}${ngay ? " (đóng ngay)" : ""}`, `${d.ten} · lớp ${d.lopTen || ""}`); hienManHinh(); } catch (e) { alert(loiTk(e)); }
}
function datLaiDiemBang(id) {
  const d = bangDiemHienTai?.d, os = [...document.querySelectorAll(".bd-diem")]; if (!d || !os.length) return;
  const dx = deXuatDiem(d.maDe?.length > 1 ? d.maDe[0].cau : d.cau); os.forEach((o, i) => (o.value = dx[i]));
}
async function luuDiemCau(id) {
  const d = bangDiemHienTai?.d; if (!d) return;
  const diem = [...document.querySelectorAll(".bd-diem")].map(o => Math.max(0, Number(o.value) || 0));
  if (!(diem.reduce((a, b) => a + b, 0) > 0)) return alert("Tổng điểm các câu phải lớn hơn 0.");
  if (!confirm("Lưu điểm từng câu? Điểm của mọi bài làm sẽ được tính lại." + (d.daChot ? "\n\nĐề đã chốt điểm: sau khi lưu hãy bấm “Chốt lại điểm”." : ""))) return;
  const diemCau = {}; (d.maDe?.length > 1 ? d.maDe.map(m => m.cau) : [d.cau]).forEach(cs => cs.forEach((cid, i) => { if (diem[i] != null) diemCau[cid] = diem[i]; }));
  try { await fbDb.collection("dapAnDe").doc(id).update({ diemCau }); DIEM_DE[id] = diemCau; hienManHinh(); } catch (e) { alert(loiTk(e)); }
}
async function moDapAnNgay(id) {
  if (!confirm("Mở đáp số cho sinh viên ngay bây giờ?")) return;
  const luc = Date.now() - 1000, lo = fbDb.batch();
  lo.update(fbDb.collection("deGiao").doc(id), { dapAnLuc: luc }); lo.update(fbDb.collection("dapAnDe").doc(id), { dapAnLuc: luc });
  try { await lo.commit(); hienManHinh(); } catch (e) { alert(loiTk(e)); }
}
async function batLoiGiai(id, mo) {
  if (!confirm(mo ? "Mở lời giải chi tiết cho sinh viên? (Sinh viên thấy lời giải khi đã được xem đáp án.)" : "Ẩn lời giải chi tiết?")) return;
  const lo = fbDb.batch();
  lo.update(fbDb.collection("deGiao").doc(id), { hienLoiGiai: mo ? "cung" : "khong" }); lo.update(fbDb.collection("loiGiaiDe").doc(id), { mo });
  try { await lo.commit(); hienManHinh(); } catch (e) { alert(loiTk(e)); }
}
async function xoaGiaoDe(id) {
  if (!confirm("Xóa bài giao này? Học sinh sẽ không thấy bài nữa (bài đã nộp vẫn còn trong máy chủ).")) return;
  try { ghiNhatKy("xoa-giao", "", (typeof bangDiemHienTai !== "undefined" && bangDiemHienTai?.d?.id === id ? bangDiemHienTai.d.ten : id)); await fbDb.collection("deGiao").doc(id).delete(); await fbDb.collection("dapAnDe").doc(id).delete().catch(() => {}); await fbDb.collection("loiGiaiDe").doc(id).delete().catch(() => {}); location.hash = "#/da-giao"; } catch (e) { alert(loiTk(e)); }
}

/* ================= HỌC SINH ================= */
let dsGiaoHS = null;
async function taiBaiGiaoHS() {
  // SV có thể học nhiều lớp học phần: lấy đề của từng lớp
  const [giao, nop] = await Promise.all([
    Promise.all((tk.hoSo.lopHoc || []).map(id => fbDb.collection("deGiao").where("lop", "==", id).get().then(s => s.docs).catch(() => []))).then(x => x.flat()),
    fbDb.collection("baiNop").where("uid", "==", tk.user.uid).get()]);
  const theoDe = Object.fromEntries(nop.docs.map(x => [x.data().deGiaoId, x.data()]));
  dsGiaoHS = giao.filter(x => trongBai(x.data(), tk.user.uid)).map(x => ({ id: x.id, ...x.data(), bai: theoDe[x.id] })).sort((a, b) => b.moLuc - a.moLuc);
  return dsGiaoHS;
}
MAN_HINH["/bai-duoc-giao"] = {
  tieuDe: "Bài được giao",
  manHinhCon: true,
  ve: () => laHStk() ? `<div id="vung-bg"><div class="trong">Đang tải…</div></div>` : `<div class="trong">Đăng nhập tài khoản học sinh để xem bài được giao.<br><br><a class="btn" href="#/tai-khoan">Đăng nhập</a></div>`,
  sauKhiVe: async () => {
    const v = document.getElementById("vung-bg"); if (!v) return;
    try {
      const ds = await taiBaiGiaoHS(), bg = Date.now();
      await Promise.all(ds.filter(d => moDapAn(d, d.bai)).map(d => taiDapAn(d, d.id).catch(() => {})));
      v.innerHTML = ds.map(d => {
        const b = d.bai, mo = bg >= d.moLuc && bg <= d.dongLuc, bt = d.loai === "bai-tap";
        const coDA = moDapAn(d, b);
        const conLan = bt && b?.daNop && mo && (!d.soLanLam || (b.lanNop || 0) < d.soLanLam);
        const xem = coDA ? ` <a class="btn phu" href="#/xem-dap-an?id=${d.id}">📄 Đáp án</a>` : "";
        const lamLai = conLan ? ` <button class="btn" onclick="batDauBaiGiao('${d.id}')">↻ Làm lại${d.soLanLam ? ` (còn ${d.soLanLam - (b.lanNop || 0)})` : ""}</button>` : "";
        const tt = b && (coDA || d.daChot) && (b.daNop || bg > d.dongLuc)
            ? `<span class="nhan-vt vt-hs">${d.daChot ? "Điểm chính thức" : b.daNop ? (bt ? `Lần ${b.lanNop || 1}${b.lichSu?.length ? " · điểm cao nhất" : ""}` : "Đã nộp") : "Hết hạn"} · ${diemVN(diemCuoi(b))} điểm</span>${b.ghiChuDiem ? `<small class="ghi-chu">GV ghi: ${hoa(b.ghiChuDiem)}</small>` : ""}${xem}${lamLai}`
          : b?.daNop ? `<span class="nhan-vt vt-hs">Đã nộp · điểm, đáp án có lúc ${gioVN(lucDapAn(d))}</span>${lamLai}`
          : bg < d.moLuc ? `<span class="nhan-vt">Mở lúc ${gioVN(d.moLuc)}</span>` : bg > d.dongLuc ? `<span class="nhan-vt">Đã hết hạn</span>`
          : `<button class="btn" onclick="batDauBaiGiao('${d.id}')">${b ? "Làm tiếp" : "Làm bài"}</button>`;
        return `<div class="the-trang dong-tk"><div><span class="nhan-loai ${bt ? "bt" : "kt"}">${bt ? "📚 Bài tập" : "📝 Kiểm tra"}</span> <b>${hoa(d.ten)}</b>
          <small>${hoa(d.lopTen || "")} · ${d.cau.length} câu${d.phut ? ` · ${d.phut} phút` : ""} · GV ${hoa(d.gvTen)}</small>
          <small>Hạn: ${gioVN(d.dongLuc)}${bt ? ` · ${d.soLanLam ? `được làm ${d.soLanLam} lần` : "làm lại không giới hạn"}` : mo && !b?.daNop ? ` · rời app ${d.soLanRoi} lần thì bị khóa` : ""}</small></div><div class="nut-hang">${tt}</div></div>`;
      }).join("") || `<div class="trong"><img class="mascot-trong" src="anh/3d/mascot-ngu.webp" alt=""><br>Chưa có bài nào được giao.</div>`;
    } catch (e) { v.innerHTML = `<div class="trong">${loiTk(e)}</div>`; }
  },
};

const refBai = id => fbDb.collection("baiNop").doc(`${id}_${tk.user.uid}`);
const lucDapAn = d => d.dapAnLuc ?? d.dongLuc;
const moDapAn = (d, b) => !!b && (Date.now() > lucDapAn(d) || (d.hienDapAn === "sau-nop" && b.lanNop > 0));
const napNoiDung = nd => (nd || []).forEach(c => { if (!CAU_THEO_ID[c.id]) CAU_THEO_ID[c.id] = { ...c }; });
/* Đáp án / nội dung lưu RIÊNG theo từng đề giao. Không ghi đè lên CAU_THEO_ID (kho dùng chung): trước đây đề giao sau,
   dùng lại câu đã đổi thứ tự phương án, ghi đè đáp án của bài cũ làm sổ điểm chấm sai. */
const DAP_AN_DE = {}, NOI_DUNG_DE = {}, LOI_GIAI_DE = {};
// Câu đúng như lúc giao đề đó: nội dung, thứ tự phương án, đáp án
const cauDe = (deId, qid) => {
  const goc = CAU_THEO_ID[qid], nd = NOI_DUNG_DE[deId]?.[qid]; if (!goc && !nd) return null;
  const lg = LOI_GIAI_DE[deId]?.[qid];
  return { ...goc, ...nd, ...DAP_AN_DE[deId]?.[qid], ...(lg !== undefined ? { loiGiaiGiao: lg } : {}) };
};
const dapAnDung = (deId, c) => c.thuTu.indexOf(CHU.indexOf(cauDe(deId, c.id)?.dapAn));   // vị trí đúng sau khi xáo (-1 nếu chưa có đáp án)
// Tải đáp án của một đề giao (GV: luôn được; HS: sau giờ đóng) để chấm, xem lời giải
async function taiDapAn(d, id) {
  napNoiDung(d.noiDung);
  NOI_DUNG_DE[id] = Object.fromEntries((d.noiDung || []).map(c => [c.id, c]));
  const s = await fbDb.collection("dapAnDe").doc(id).get();
  if (s.exists) { DIEM_DE[id] = s.data().diemCau || null; DAP_AN_DE[id] = s.data().cau || {}; }
  // lời giải: chỉ đọc được khi GV đã mở (luật Firestore); không được thì bỏ qua
  try { const lg = await fbDb.collection("loiGiaiDe").doc(id).get(); if (lg.exists) LOI_GIAI_DE[id] = lg.data().cau; } catch {}
  return s.exists;
}
if (baiLam?.giao?.noiDung) napNoiDung(baiLam.giao.noiDung);
async function batDauBaiGiao(id) {
  const d = (dsGiaoHS || []).find(x => x.id === id); if (!d) return;
  const bt = d.loai === "bai-tap", cgl = d.chongGianLan !== false;
  try {
    const snap = await refBai(id).get(), cu = snap.exists ? snap.data() : null;
    const lamLai = cu?.daNop;
    if (lamLai && !(bt && (!d.soLanLam || (cu.lanNop || 0) < d.soLanLam))) return alert("Em đã nộp bài này rồi.");
    if (!confirm(`${lamLai ? "Làm lại" : "Bắt đầu"} "${d.ten}"?\n\n${d.phut ? `• Thời gian: ${d.phut} phút, đồng hồ chỉ chạy từ lúc em bấm OK.${Math.floor((d.dongLuc - Date.now()) / 60000) < d.phut ? ` Vì bài đóng lúc ${gioVN(d.dongLuc)} nên em chỉ còn ${Math.max(0, Math.floor((d.dongLuc - Date.now()) / 60000))} phút.` : ""} Hệ thống tự đóng bài lúc ${gioVN(d.dongLuc)}.` : `• Không bấm giờ, nộp trước hạn ${gioVN(d.dongLuc)}.`}\n${cgl ? `• Bài làm toàn màn hình. Rời app sẽ bị ghi lại và báo giáo viên; rời đủ ${d.soLanRoi} lần bài bị khóa và tự nộp.\n• Mỗi lúc chỉ làm trên một máy.` : "• Có thể thoát ra xem lí thuyết rồi quay lại làm tiếp."}${lamLai ? `\n• Điểm lấy lần làm cao nhất.` : ""}`)) return;
    if (cgl) vaoToanManHinh();
    const phien = baiLam?.giao?.id === id ? baiLam.giao.phien : Math.random().toString(36).slice(2);
    if (cu && !lamLai && cu.phien !== phien && Date.now() - (cu.capNhat || 0) < 150000)
      return alert("Bài này đang được làm trên một máy khác. Chỉ được làm trên một máy. Nếu đó là máy của em, hãy đóng app ở máy kia, đợi 1 phút rồi thử lại.");
    if (!d.noiDung && !d.cau.every(x => CAU_THEO_ID[x])) return alert("Đề này được giao theo cách cũ. Nhờ giáo viên giao lại.");
    napNoiDung(d.noiDung);
    // Đề nhiều mã: mỗi SV cố định một mã (theo mã hóa uid + id bài), rồi xáo thứ tự câu / phương án riêng của em
    const phienBan = maDeCua(d, id, tk.user.uid), dsGoc = phienBan ? phienBan.cau : d.cau;
    let cau = lamLai ? null : cu?.cau;
    if (!cau) { const m = taoMaDe(dsGoc, 1, true, true, hatTu(tk.user.uid + id + (cu?.lanNop || 0)))[0]; cau = m.thuTu.map(i => ({ id: dsGoc[i], thuTu: m.pa[i] })); }
    const batDau = lamLai ? Date.now() : cu?.batDau || Date.now(), roi = lamLai ? [] : cu?.roi || [];
    // Làm tiếp: đáp án còn trên máy này (cùng lượt làm, máy này ghi lần cuối) được ưu tiên hơn bản trên máy chủ — bản máy chủ có thể cũ (mất mạng, hết hạn mức)
    const trenMay = !lamLai && cu && baiLam?.giao?.id === id && baiLam.giao.phien === cu.phien && baiLam.batDau === cu.batDau && JSON.stringify(baiLam.cau) === JSON.stringify(cau) ? baiLam.chon : null;
    const bai = { deGiaoId: id, uid: tk.user.uid, hoTen: tk.hoSo.hoTen, maHS: tk.hoSo.maHS || "", lop: d.lop, cau,
      chon: lamLai ? cau.map(() => null) : cau.map((_, i) => trenMay?.[i] ?? cu?.chon?.[i] ?? null), batDau, capNhat: Date.now(), phien, roi, daNop: false, lanNop: cu?.lanNop || 0,
      ...(phienBan ? { maDe: phienBan.ma } : {}),
      ...(lamLai ? { lichSu: [...(cu.lichSu || []), { lan: cu.lanNop || 1, nopLuc: cu.nopLuc || 0, soCau: cu.cau?.length || 0, cau: cu.cau || [], chon: cu.chon || [] }] } : {}) };
    await refBai(id).set(bai, lamLai || !cu ? undefined : { merge: true });
    baiLam = { cau, chon: bai.chon, cheDo: "thi", viTri: 0, batDau, ketThuc: null,
      hanGio: Math.max(1000, Math.min(d.phut ? d.phut * 60000 : Infinity, d.dongLuc - batDau)),
      giao: { id, ten: d.ten, soLanRoi: d.soLanRoi, dongLuc: d.dongLuc, noiDung: d.noiDung, phien, roi, daGui: false,
        loai: d.loai || "kiem-tra", chongGianLan: cgl, hienDapAn: d.hienDapAn || "sau-han", dapAnLuc: lucDapAn(d), soLanLam: d.soLanLam || 1, lanNop: bai.lanNop } };
    luuBaiLam(); location.hash = "#/lam-bai";
  } catch (e) { alert(loiTk(e)); }
}

// Đồng bộ bài làm lên máy chủ và giữ "phiên" để chặn làm trên 2 máy.
// Tiết kiệm hạn mức Firebase (gói miễn phí 20 nghìn ghi / 50 nghìn đọc mỗi ngày, 68 em làm 1 giờ từng chạm trần):
//  • định kì 60 giây một lần (cũng là "nhịp tim" cho màn Theo dõi: quá 150 giây không thấy = mất kết nối);
//  • chọn đáp án: gom lại 6 giây rồi ghi một lần, chỉ GHI, không đọc;
//  • đọc máy chủ (GV thu bài? mở trên máy khác?) chỉ 1 trong 2 lần định kì, và ngay khi lệnh ghi bị từ chối.
const NHIP_DONG_BO = 60000;
let henDongBo = null, soLanDongBo = 0, dangDongBo = 0;
async function kiemTraMayChu() {
  const snap = await refBai(baiLam.giao.id).get();
  if (snap.exists && snap.data().daNop) {   // giáo viên đã thu bài
    Object.assign(baiLam.giao, { daGui: true, lyDo: snap.data().lyDo || "gv-thu" }); baiLam.ketThuc = snap.data().nopLuc || Date.now(); luuBaiLam();
    thoatDangThi(); location.hash = "#/ket-qua"; setTimeout(() => alert("Giáo viên đã thu bài của em."), 50); return;
  }
  if (snap.exists && snap.data().phien !== baiLam.giao.phien) khoaVaThoat("Bài này vừa được mở trên máy khác. Máy này dừng làm bài.");
}
async function dongBoBai(chiGhi = false) {
  if (!dangGiao() || !fbDb || !tk.user || Date.now() - dangDongBo < 30000) return;   // đang có lượt đồng bộ chưa xong thì không chồng thêm
  dangDongBo = Date.now();
  try {
    if (!chiGhi && soLanDongBo++ % 2 === 0) { await kiemTraMayChu(); if (!dangGiao()) return; }
    await refBai(baiLam.giao.id).update({ chon: baiLam.chon, capNhat: Date.now(), roi: baiLam.giao.roi, dangRoi: roiLuc ? { luc: roiLuc, loai: roiLoai } : null });
  } catch (e) {
    console.warn("đồng bộ", e);
    if (e.code === "permission-denied" && dangGiao()) { try { await kiemTraMayChu(); } catch {} }   // ghi bị từ chối: có thể GV đã thu bài / bài bị khóa
  } finally { dangDongBo = 0; }
}
function khoaVaThoat(tb) { baiLam = null; luuBaiLam(); thoatDangThi(); alert(tb); location.hash = "#/bai-duoc-giao"; }
setInterval(() => { if (dangGiao() && location.hash.startsWith("#/lam-bai")) dongBoBai(); }, NHIP_DONG_BO);
const chonGoc = chonPhuongAn;
chonPhuongAn = function (j) { chonGoc(j); if (dangGiao()) { clearTimeout(henDongBo); henDongBo = setTimeout(() => dongBoBai(true), 6000); } };

let soLanGui = 0;
async function guiBaiGiao() {
  if (!baiLam?.giao || !baiLam.ketThuc || baiLam.giao.daGui) return;
  const lyDo = baiLam.giao.lyDo || (baiLam.ketThuc - baiLam.batDau >= baiLam.hanGio - 1500 ? "het-gio" : "");
  try {
    const lanNop = (baiLam.giao.lanNop || 0) + 1;
    await refBai(baiLam.giao.id).update({ chon: baiLam.chon, roi: baiLam.giao.roi, daNop: true, nopLuc: baiLam.ketThuc, lyDo, lanNop, capNhat: Date.now() });
    baiLam.giao.daGui = true; baiLam.giao.lanNop = lanNop; luuBaiLam(); if (location.hash.startsWith("#/ket-qua")) hienManHinh();
  } catch (e) {
    console.warn("nộp", e); setTimeout(guiBaiGiao, Math.min(120000, 15000 * 2 ** Math.min(soLanGui++, 3)));   // tự thử lại 15, 30, 60, 120 giây…: giáo viên gia hạn giờ đóng thì bài tự được gửi, miễn em còn mở app
    if (baiLam?.giao && baiLam.giao.loiGui !== e.code) { baiLam.giao.loiGui = e.code || "loi"; luuBaiLam(); if (location.hash.startsWith("#/ket-qua")) hienManHinh(); }
  }
}

// Màn kết quả của bài được giao: chỉ báo đã nộp và điểm, không hiện đáp án
const veKetQuaGoc = MAN_HINH["/ket-qua"].ve;
MAN_HINH["/ket-qua"].ve = () => {
  if (!baiLam?.giao || !baiLam.ketThuc) return veKetQuaGoc();
  const g = baiLam.giao;
  return `<div class="the-trang form-tk" style="text-align:center">
    <img class="mascot-giua" src="anh/3d/mascot-${!g.daGui ? "cho" : g.lyDo === "roi-app" || g.lyDo === "gv-thu" ? "sai" : "dung"}.webp" alt="">
    <h3>${hoa(g.ten)}</h3>
    <p>${g.daGui ? "✅ Đã nộp bài lên máy chủ." : "⏳ Đang gửi bài… Giữ kết nối mạng, đừng đóng app."}</p>
    ${!g.daGui && g.loiGui === "permission-denied" ? `<p class="loi-tk">Chưa gửi được bài: có thể bài đã quá giờ đóng. Em báo ngay cho giáo viên và <b>giữ nguyên app đang mở</b>: khi giáo viên gia hạn giờ đóng, bài sẽ tự được gửi.</p>` : ""}
    ${g.lyDo === "roi-app" ? `<p class="loi-tk">Bài bị khóa và tự nộp vì rời app đủ ${g.soLanRoi} lần.</p>` : g.lyDo === "gv-thu" ? `<p class="loi-tk">Giáo viên đã thu bài.</p>` : ""}
    <p>Đã làm ${baiLam.chon.filter(x => x !== null).length}/${baiLam.cau.length} câu${g.chongGianLan !== false ? ` · rời app ${g.roi.length} lần` : ""}${g.loai === "bai-tap" ? ` · lần làm thứ ${g.lanNop || 1}` : ""}</p>
    ${g.hienDapAn === "sau-nop" && g.daGui ? `<a class="btn full" href="#/xem-dap-an?id=${g.id}">📄 Xem điểm và đáp án</a>`
      : `<p class="ghi-chu"><b>Điểm và đáp án</b> mở trong mục Bài được giao lúc ${gioVN(g.dapAnLuc ?? g.dongLuc)}.</p>`}
    <a class="btn full" href="#/bai-duoc-giao">Về danh sách bài</a></div>`;
};

/* ---------- Học sinh xem đáp án + lời giải sau khi đề đóng ---------- */
MAN_HINH["/xem-dap-an"] = {
  tieuDe: "Đáp án",
  manHinhCon: true,
  ve: () => tk.user ? `<div id="vung-da"><div class="trong">Đang tải…</div></div>` : `<div class="trong">Hãy đăng nhập.</div>`,
  sauKhiVe: async () => {
    const v = document.getElementById("vung-da"); if (!v) return;
    try {
      const id = thamSoHash().get("id"), d = (await fbDb.collection("deGiao").doc(id).get()).data();
      const snap = await refBai(id).get();
      if (!snap.exists) { v.innerHTML = `<div class="trong">Em chưa làm bài này.</div>`; return; }
      if (!moDapAn(d, snap.data())) { v.innerHTML = `<div class="trong">Đáp án mở lúc ${gioVN(lucDapAn(d))}.</div>`; return; }
      await taiDapAn(d, id);
      const b = snap.data(), { dung } = chamBai(b), diem = diemCuoi(b);
      v.innerHTML = lamToan(`<div class="the-trang"><b>${hoa(d.ten)}</b><p>${hoa(b.hoTen)} · ${dung}/${b.cau.length} câu đúng · <b>${diemVN(diem)} điểm</b></p>
        <button class="btn phu" onclick="window.print()">🖨 In / lưu PDF</button></div>
        ${b.cau.map((c, i) => {
          const goc = cauDe(id, c.id); if (!goc) return "";
          const chon = b.chon[i], dungVT = dapAnDung(id, c), tt = chon === null ? "bo" : chon === dungVT ? "dung" : "sai";
          return `<div class="the-trang xem-lai ${tt}"><b>Câu ${i + 1}: ${chon === null ? "bỏ trống" : "chọn " + CHU[chon]} · đáp án ${CHU[dungVT]} ${tt === "dung" ? "✓" : tt === "sai" ? "✗" : ""}</b>
            ${goc.dan ? `<div class="de-dan">${goc.dan}</div>` : ""}<div class="de-cau">${goc.de}</div>${bangTin(goc)}
            <div class="phuong-an">${c.thuTu.map((k, j) => `<button disabled class="${j === dungVT ? "dung" : j === chon ? "sai" : "mo"}"><span class="chu">${CHU[j]}</span><span class="nd">${goc.phuongAn[k]}</span></button>`).join("")}</div>
            ${(goc.loiGiaiGiao ?? (laGVtk() ? goc.loiGiai : "")) ? `<div class="loi-giai"><b>Lời giải</b><div>${goc.loiGiaiGiao ?? goc.loiGiai}</div></div>` : ""}</div>`;
        }).join("")}`);
    } catch (e) { v.innerHTML = `<div class="trong">${loiTk(e)}</div>`; }
  },
};

/* ---------- Theo dõi trực tiếp (GV / QTV): cập nhật ngay khi HS vi phạm, có tiếng báo ---------- */
let huyTheoDoi = null, amThanh = null;
const daThay = {};   // uid → số vi phạm đã thấy
function moAmThanh() {   // tạo / đánh thức bộ phát âm thanh (gọi sớm nhất có thể để tiếng kêu không bị trễ)
  amThanh = amThanh || new (window.AudioContext || window.webkitAudioContext)();
  if (amThanh.state === "suspended") amThanh.resume?.();
  return amThanh;
}
let dangKeu = false;
function tiengBao() {   // đúng 3 tiếng "ting" rồi ngắt; đang kêu thì bỏ qua lệnh kêu mới (không chồng, không kêu mãi)
  if (dangKeu) return;
  try {
    const A = moAmThanh(); dangKeu = true; setTimeout(() => (dangKeu = false), 1200);
    const phat = () => [0, .17, .34].forEach(t => { const o = A.createOscillator(), g = A.createGain(), T = A.currentTime + t; o.type = "sine"; o.frequency.value = 1320;
      g.gain.setValueAtTime(.0001, T); g.gain.exponentialRampToValueAtTime(.5, T + .008); g.gain.exponentialRampToValueAtTime(.0001, T + .15);
      o.connect(g); g.connect(A.destination); o.start(T); o.stop(T + .18); });
    if (A.state === "running") phat(); else A.resume().then(phat).catch(() => {});   // chưa mở khóa thì đợi mở xong mới phát, không dồn nhiều lượt
    navigator.vibrate?.([120, 60, 120, 60, 120]);
  } catch { dangKeu = false; }
}
// Mở khóa âm thanh của trình duyệt bằng lần chạm đầu tiên của giáo viên
["pointerdown", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, () => { if (laGVtk()) { try { moAmThanh(); } catch {} } }, { passive: true }));

/* ---------- Cảnh báo thời gian thực cho giáo viên: học sinh rời app trong lúc kiểm tra ----------
   Nghe baiNop của các bài đang mở (mọi màn hình). Có em vừa rời app (dangRoi) hoặc thêm một lần vi phạm (roi):
   kêu "ting ting" và hiện tên em ngay trên đầu màn hình. */
let huyCanhBaoGV = [], hienDeGV = [], nhoCanhBao = {};
/* Một đăng ký nghe baiNop cho mỗi đề, dùng chung cho cảnh báo toàn cục và màn Theo dõi (trước đây mỗi nơi tự nghe → mọi lượt ghi của SV bị tính đọc 2 lần). */
const NGHE_BAI = {};
function ngheBaiNop(deId, cb) {
  let n = NGHE_BAI[deId];
  if (!n) {
    n = NGHE_BAI[deId] = { snap: null, ds: new Set(), huy: null };
    n.huy = fbDb.collection("baiNop").where("deGiaoId", "==", deId).onSnapshot(snap => { n.snap = snap; [...n.ds].forEach(f => f(snap)); }, e => { delete NGHE_BAI[deId]; [...n.ds].forEach(f => f(null, e)); });
  }
  n.ds.add(cb); if (n.snap) cb(n.snap);   // người đến sau nhận ngay bản mới nhất, không tốn thêm lượt đọc
  return () => { n.ds.delete(cb); if (!n.ds.size) { n.huy(); delete NGHE_BAI[deId]; } };
}
const lucBaoCuoi = {};
function hienCanhBaoGV(u, b, de, kieu) {
  const kh = b.deGiaoId + "_" + b.uid;
  if (kieu !== "tu-nop" && kieu !== "nop" && Date.now() - (lucBaoCuoi[kh] || 0) < 10000) return;   // một em: tối đa một cảnh báo mỗi 10 giây
  lucBaoCuoi[kh] = Date.now();
  tiengBao();   // kêu ngay lập tức, rồi mới dựng khung cảnh báo
  let kho = document.getElementById("canh-bao-gv");
  if (!kho) { kho = document.createElement("div"); kho.id = "canh-bao-gv"; document.body.append(kho); }
  const n = b.roi?.length || 0, phai = de.soLanRoi ?? 3;
  const tre = b.dangRoi?.luc ? Math.max(0, Math.round((Date.now() - b.dangRoi.luc) / 1000)) : 0;
  const tt = kieu === "nop" ? (b.lyDo === "het-gio" ? "đã nộp bài (hết giờ tự nộp)" : "đã nộp bài") : kieu === "tu-nop" ? `bị khóa vì rời app đủ ${phai} lần` : kieu === "dang" ? `vừa rời app (đang ở ngoài)` : `vừa quay lại · vi phạm lần ${n}/${phai}`;
  const o = document.createElement("div"); o.className = "cb-gv";
  if (kieu === "nop") o.classList.add("cb-nop");
  o.innerHTML = `<div><b>${kieu === "nop" ? "✅" : "⚠️"} ${hoa(b.hoTen || "Học sinh")}</b> <small>${hoa(b.maHS || "")}</small><br><span>${tt} · ${hoa(de.ten)} · ${gioVN(Date.now()).split(" ")[0]}${kieu === "dang" && tre > 3 ? ` · tin đến trễ ${tre} giây` : ""}</span></div>
    <a class="btn nho" href="#/theo-doi?id=${b.deGiaoId}">Xem</a>${kieu === "tu-nop" ? `<button class="btn nho phu" data-mk="1">🔓 Mở khóa</button>` : ""}<button class="btn nho phu" data-dong="1" aria-label="Đóng">✕</button>`;
  o.querySelector("[data-dong]").onclick = () => o.remove();
  const mk = o.querySelector("[data-mk]"); if (mk) mk.onclick = () => { moKhoaBai(b.deGiaoId, b.uid); o.remove(); };
  kho.prepend(o); while (kho.children.length > 5) kho.lastChild.remove();
  setTimeout(() => o.remove(), 25000);
}
function xuLyThayDoiBai(de, snap, lanDau) {
  snap.docChanges().forEach(ch => {
    if (ch.type === "removed") return;
    const b = ch.doc.data(), key = ch.doc.id, n = b.roi?.length || 0, dang = b.dangRoi?.luc || 0, cu = nhoCanhBao[key];
    if (!cu) {   // lần đầu thấy bài này: ghi nhận, chỉ báo nếu em đang ở ngoài app rất gần đây
      nhoCanhBao[key] = { n, dang, cho: !!dang };
      nhoCanhBao[key].nop = !!b.daNop;
      if (dang && Date.now() - dang < 120000 && !b.daNop) hienCanhBaoGV(b, b, de, "dang");
      else if (b.daNop && b.lyDo !== "gv-thu" && Date.now() - (b.nopLuc || 0) < 60000) hienCanhBaoGV(b, b, de, "nop");
      return;
    }
    if (dang && dang !== cu.dang && !b.daNop) { cu.cho = true; hienCanhBaoGV(b, b, de, "dang"); }
    else if (n > cu.n) { const daBao = cu.cho; cu.cho = false; if (b.daNop && b.lyDo === "roi-app") { hienCanhBaoGV(b, b, de, "tu-nop"); cu.nop = true; } else if (!daBao) hienCanhBaoGV(b, b, de, "quay-lai"); }
    else if (!dang) cu.cho = false;
    if (b.daNop && !cu.nop) { cu.nop = true; if (b.lyDo !== "gv-thu") hienCanhBaoGV(b, b, de, "nop"); }   // vừa nộp bài: kêu + rung + hiện trên đầu màn hình
    else if (!b.daNop) cu.nop = false;
    Object.assign(cu, { n, dang });
  });
}
let idCanhBao = "";
async function batCanhBaoGV() {
  if (!fbDb || !tk.user || !laGVtk()) { huyCanhBaoGV.forEach(f => f()); huyCanhBaoGV = []; nhoCanhBao = {}; idCanhBao = ""; return; }
  try {
    let q = fbDb.collection("deGiao"); if (tk.hoSo.vaiTro !== "qtv") q = q.where("gvUid", "==", tk.user.uid);
    const bg = Date.now(), ds = (await q.get()).docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(d => d.loai !== "bai-tap" && bg >= d.moLuc - 60000 && bg <= d.dongLuc + 600000);
    const khoa = tk.user.uid + ":" + ds.map(d => d.id).sort().join(",");
    if (khoa === idCanhBao) return;   // vẫn đúng các bài đang mở → giữ nguyên đăng ký, không bỏ sót sự kiện
    huyCanhBaoGV.forEach(f => f()); huyCanhBaoGV = []; nhoCanhBao = {}; idCanhBao = khoa;
    ds.forEach(de => huyCanhBaoGV.push(ngheBaiNop(de.id, snap => { if (snap) xuLyThayDoiBai(de, snap); })));
  } catch (e) { console.warn("cảnh báo GV", e); }
}
window.addEventListener("tk-san", batCanhBaoGV);
setInterval(() => { if (laGVtk() && !document.hidden) batCanhBaoGV(); }, 900000);   // làm mới danh sách bài đang mở mỗi 15 phút (bài mới giao thì nghe ngay)
/* ---------- Theo dõi trực tiếp (GV): trạng thái từng em rõ ràng, lọc theo trạng thái, tìm tên / mã, ưu tiên em cần chú ý ---------- */
const TD = { ma: "", loc: "", tu: "", sap: "uu-tien", bai: {}, hs: [], d: null, id: "", stt: {}, timer: null };
const TD_TT = { ngoai: ["🚨", "Ở ngoài app", "do"], khoa: ["🔒", "Bị khóa", "do"], mat: ["⚪", "Mất kết nối", "xam"], lam: ["✍️", "Đang làm", "xanh-d"], chua: ["⬜", "Chưa vào bài", "xam"], nop: ["✅", "Đã nộp", "xanh"], thu: ["📥", "GV đã thu", "xanh"] };
const tdTruoc = ms => { const g = Math.max(0, Math.round((Date.now() - ms) / 1000)); return g < 60 ? g + " giây trước" : g < 3600 ? Math.round(g / 60) + " phút trước" : Math.round(g / 3600) + " giờ trước"; };
const tdGio = ms => new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
function tdTrangThai(b) {
  if (!b) return "chua";
  if (b.daNop) return b.lyDo === "roi-app" ? "khoa" : b.lyDo === "gv-thu" ? "thu" : "nop";
  if (b.dangRoi) return "ngoai";
  return Date.now() - (b.capNhat || 0) < 150000 ? "lam" : "mat";   // nhịp đồng bộ của SV là 60 giây
}
const TD_UU_TIEN = { ngoai: 0, khoa: 1, mat: 2, lam: 3, chua: 4, thu: 5, nop: 6 };
MAN_HINH["/theo-doi"] = {
  tieuDe: "Theo dõi trực tiếp",
  manHinhCon: true,
  ve: () => `<div id="vung-td"><div class="trong">Đang kết nối…</div></div>`,
  sauKhiVe: async () => {
    const v = document.getElementById("vung-td"); if (!v || !laGVtk()) return;
    huyTheoDoi?.();
    try {
      const id = thamSoHash().get("id"), d = (await fbDb.collection("deGiao").doc(id).get()).data();
      await taiDapAn(d, id);
      const [hsS, lopS] = await Promise.all([fbDb.collection("nguoiDung").where("lopHoc", "array-contains", d.lop).get(), fbDb.collection("lop").doc(d.lop).get().catch(() => null)]);
      const stt = lopS?.data?.()?.danhSach || {};
      const hs = hsS.docs.map(x => ({ uid: x.id, ...x.data() })).filter(u => (u.vaiTro === "hs" || !u.vaiTro) && trongBai(d, u))
        .sort((a, b) => (stt[a.uid]?.s ?? 1e6) - (stt[b.uid]?.s ?? 1e6) || a.hoTen.split(" ").pop().localeCompare(b.hoTen.split(" ").pop(), "vi") || a.hoTen.localeCompare(b.hoTen, "vi"))
        .map((u, i) => ({ ...u, stt: stt[u.uid]?.s ?? i + 1 }));
      Object.assign(TD, { ma: "", loc: "", tu: "", sap: "uu-tien", bai: {}, hs, d, id, stt });
      v.innerHTML = `<div class="the-trang td-dau"><b>${hoa(d.ten)}</b> · Lớp ${hoa(d.lopTen || d.lop)}
          <p class="ghi-chu">Đóng đề: ${gioVN(d.dongLuc)} · Mở màn này trong giờ kiểm tra: em nào ra ngoài app hoặc vi phạm thì dòng đó đỏ lên và có tiếng “ting”.</p>
          <div id="td-tong"></div></div>
        <div class="hang-loc td-loc"><input type="search" placeholder="🔍 Tìm tên, mã SV, số thứ tự…" oninput="TD.tu=this.value;tdVe()"><select onchange="TD.sap=this.value;tdVe()" aria-label="Sắp xếp"><option value="uu-tien">Cần chú ý trước</option><option value="stt">Theo số thứ tự</option><option value="ten">Theo tên</option></select>${d.maDe?.length > 1 ? `<select onchange="TD.ma=this.value;tdVe()" aria-label="Mã đề"><option value="">Mọi mã đề</option>${d.maDe.map(m => `<option value="${hoa(m.ma)}">Mã ${hoa(m.ma)}</option>`).join("")}</select>` : ""}</div>
        <div id="td-chip" class="chip-hang td-chip"></div><p class="ghi-chu" id="td-dem"></p><div id="td-ds"></div>
        <div class="nut-hang"><button class="btn phu" onclick="tiengBao()">🔔 Thử / bật âm thanh</button></div>`;
      let lanDau = true;
      const huySnap = ngheBaiNop(id, (snap, e) => {
        if (e) { v.innerHTML = `<div class="trong">${loiTk(e)}</div>`; return; }
        if (!document.getElementById("td-ds")) return;
        TD.bai = Object.fromEntries(snap.docs.map(x => [x.data().uid, x.data()])); const bg = Date.now(); let moi = false;
        hs.forEach(u => { const n = TD.bai[u.uid]?.roi?.length || 0; if (!lanDau && n > (daThay[u.uid] || 0)) { moi = true; u.moi = bg; } daThay[u.uid] = n; });
        if (moi && !huyCanhBaoGV.length) tiengBao();   // cảnh báo toàn cục đã kêu rồi thì màn này chỉ tô đỏ
        lanDau = false; tdVe();
      });
      clearInterval(TD.timer); TD.timer = setInterval(() => document.getElementById("td-ds") ? tdVe() : clearInterval(TD.timer), 15000);   // làm tươi “mất kết nối / x phút trước” khi không có thay đổi mới
      huyTheoDoi = () => { huySnap(); clearInterval(TD.timer); };
    } catch (e) { v.innerHTML = `<div class="trong">${loiTk(e)}</div>`; }
  },
};
function tdVe() {
  const o = document.getElementById("td-ds"); if (!o) return;
  const { hs, bai, d, id } = TD, dem = { chua: 0, lam: 0, nop: 0, ngoai: 0, mat: 0, vp: 0 }, tt = {};
  hs.forEach(u => { const b = bai[u.uid], k = tt[u.uid] = tdTrangThai(b); if (k === "chua") dem.chua++; else if (k === "nop" || k === "thu" || k === "khoa") dem.nop++; else dem.lam++; if (k === "ngoai") dem.ngoai++; if (k === "mat") dem.mat++; if (b?.roi?.length) dem.vp++; });
  const pct = hs.length ? Math.round(dem.nop / hs.length * 100) : 0, ve = [["", `Tất cả ${hs.length}`], ["chua", `⬜ Chưa vào ${dem.chua}`], ["lam", `✍️ Đang làm ${dem.lam}`], ["nop", `✅ Đã nộp ${dem.nop}`], ["ngoai", `🚨 Ở ngoài app ${dem.ngoai}`], ["mat", `⚪ Mất kết nối ${dem.mat}`], ["vp", `⚠️ Có vi phạm ${dem.vp}`]];
  const tong = document.getElementById("td-tong"); if (tong) tong.innerHTML = `<div class="td-so"><div class="chua"><b>${dem.chua}</b><small>Chưa vào</small></div><div class="lam"><b>${dem.lam}</b><small>Đang làm</small></div><div class="nop"><b>${dem.nop}</b><small>Đã nộp</small></div><div class="vp"><b>${dem.vp}</b><small>Vi phạm</small></div></div>
    <div class="td-thanh" title="Đã nộp ${pct}%"><i style="width:${pct}%"></i></div><small class="ghi-chu">Đã nộp ${dem.nop}/${hs.length} (${pct}%)${dem.ngoai ? ` · <b class="chu-do">🚨 ${dem.ngoai} em đang ở ngoài app</b>` : ""}${dem.mat ? ` · ⚪ ${dem.mat} em mất kết nối` : ""}</small>`;
  const chip = document.getElementById("td-chip"); if (chip) chip.innerHTML = ve.map(([k, t]) => `<button class="chip-nhanh ${TD.loc === k ? "chon" : ""}" onclick="TD.loc='${k}';tdVe()">${t}</button>`).join("");
  const tu = boDau(TD.tu.trim()), khop = { "": () => true, chua: u => tt[u.uid] === "chua", lam: u => ["lam", "ngoai", "mat"].includes(tt[u.uid]), nop: u => ["nop", "thu", "khoa"].includes(tt[u.uid]), ngoai: u => tt[u.uid] === "ngoai", mat: u => tt[u.uid] === "mat", vp: u => bai[u.uid]?.roi?.length > 0 };
  let ds = hs.filter(u => khop[TD.loc](u) && (!TD.ma || maDeSV(d, id, u.uid, bai[u.uid]) === TD.ma) && (!tu || boDau(`${u.hoTen} ${u.maHS || ""} ${u.stt}`).includes(tu)));
  if (TD.sap === "uu-tien") ds = [...ds].sort((a, b) => TD_UU_TIEN[tt[a.uid]] - TD_UU_TIEN[tt[b.uid]] || (bai[b.uid]?.roi?.length || 0) - (bai[a.uid]?.roi?.length || 0) || a.stt - b.stt);
  else if (TD.sap === "ten") ds = [...ds].sort((a, b) => a.hoTen.split(" ").pop().localeCompare(b.hoTen.split(" ").pop(), "vi") || a.hoTen.localeCompare(b.hoTen, "vi"));
  const dm = document.getElementById("td-dem"); if (dm) dm.textContent = tu || TD.loc ? `Đang hiện ${ds.length}/${hs.length} sinh viên` : "";
  const bg = Date.now();
  o.innerHTML = ds.map(u => {
    const b = bai[u.uid], k = tt[u.uid], t = TD_TT[k], n = b?.roi?.length || 0, cuoi = b?.roi?.[n - 1], tl = b?.cau?.length || 0, xong = b?.chon ? b.chon.filter(x => x !== null).length : 0;
    let chiTiet = "";
    if (k === "chua") chiTiet = d.moLuc > bg ? `Đề chưa mở` : "Chưa mở bài";
    else if (k === "nop" || k === "thu" || k === "khoa") chiTiet = `${diemVN(chamBai(b).diem)} điểm · ${b.nopLuc ? "nộp lúc " + tdGio(b.nopLuc) : ""}${k === "thu" ? " (GV thu bài)" : k === "khoa" ? " (tự nộp vì rời app đủ số lần)" : ""}`;
    else if (k === "ngoai") chiTiet = `Ra ngoài app từ ${tdGio(b.dangRoi.luc)} (${tdTruoc(b.dangRoi.luc)}) · đã làm ${xong}/${tl} câu`;
    else if (k === "mat") chiTiet = `Lần cuối thấy ${b.capNhat ? tdTruoc(b.capNhat) : "—"} · đã làm ${xong}/${tl} câu`;
    else chiTiet = `Đã làm ${xong}/${tl} câu · hoạt động ${tdTruoc(b.capNhat)}`;
    const thanh = tl && (k === "lam" || k === "ngoai" || k === "mat") ? `<div class="td-tien"><i style="width:${Math.round(xong / tl * 100)}%"></i></div>` : "";
    return `<div class="the-trang dong-td td-${t[2]} ${n ? "co-vp" : ""} ${u.moi && bg - u.moi < 15000 ? "vp-moi" : ""}"><span class="stt-sv">${u.stt}</span>${anhDaiDien(u, 38)}
      <div class="giua"><b>${hoa(u.hoTen)}</b> <small class="ghi-chu">${hoa(u.maHS || "")}</small>${d.maDe?.length > 1 ? ` <b class="nhan-ma">Mã ${hoa(maDeSV(d, id, u.uid, b))}</b>` : ""}
        <span class="td-nhan td-${t[2]}">${t[0]} ${t[1]}</span><small>${chiTiet}</small>${thanh}
        ${n ? `<small class="vp">⚠️ ${n} lần vi phạm · gần nhất: ${moTaRoi(cuoi)}</small>` : ""}</div>
      ${b && !b.daNop ? `<button class="btn phu" onclick="thuBai('${id}','${u.uid}')">Thu bài</button>` : b?.daNop && (b.lyDo === "roi-app" || b.lyDo === "gv-thu") ? `<button class="btn phu" onclick="moKhoaBai('${id}','${u.uid}')">🔓 Mở khóa</button>` : ""}</div>`;
  }).join("") || `<div class="trong">Không có sinh viên nào khớp.</div>`;
}
window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#/theo-doi")) { huyTheoDoi?.(); huyTheoDoi = null; } });
// Bài bị khóa (tự nộp vì rời app) hoặc đã thu: GV cân nhắc mức độ vi phạm, nếu chưa nghiêm trọng thì mở khóa cho em làm tiếp / làm lại
async function moKhoaBai(idDe, uid) {
  try {
    const [sd, sb] = await Promise.all([fbDb.collection("deGiao").doc(idDe).get(), fbDb.collection("baiNop").doc(`${idDe}_${uid}`).get()]);
    const d = sd.data(), b = sb.data(); if (!d || !b) return alert("Không tìm thấy bài.");
    if (!b.daNop) return alert("Bài này chưa bị khóa.");
    if (Date.now() > d.dongLuc) return alert("Đề đã quá giờ đóng. Gia hạn giờ đóng trước (Bảng điểm → Giờ đóng bài) rồi mở khóa.");
    const vp = b.roi?.length || 0, nam = LY_DO_KHOA[b.lyDo] || "đã nộp";
    const k = prompt(`Mở khóa cho ${b.hoTen || "học sinh"}?\n(Bài ${nam}; em đã rời app ${vp} lần)\n\n1 = Làm tiếp: giữ các câu đã chọn, tính tiếp thời gian còn lại\n2 = Làm lại từ đầu: xóa bài đã làm, tính giờ mới\n\nSố lần rời app được tính lại từ 0; lịch sử vi phạm vẫn được lưu.`, "1");
    if (k !== "1" && k !== "2") return;
    const xoa = firebase.firestore.FieldValue.delete(), lamLai = k === "2", bg = Date.now();
    const cap = { daNop: false, lyDo: xoa, thuLuc: xoa, soCauLucThu: xoa, nopLuc: xoa, diemChot: xoa, dung: xoa, dangRoi: null, roi: [], roiCu: [...(b.roiCu || []), ...(b.roi || [])], phien: xoa, capNhat: 0,
      lanNop: Math.max(0, (b.lanNop || 1) - 1), moKhoa: [...(b.moKhoa || []), { luc: bg, kieu: lamLai ? "lam-lai" : "lam-tiep", boi: tk.user.uid }],
      batDau: lamLai ? bg : Math.max(0, bg - ((b.nopLuc || bg) - (b.batDau || bg))) };
    if (lamLai) cap.chon = (b.cau || []).map(() => null);
    await fbDb.collection("baiNop").doc(`${idDe}_${uid}`).update(cap);
    ghiNhatKy("mo-khoa-bai", lamLai ? "làm lại từ đầu" : "làm tiếp", `${b.hoTen || uid} · ${d.ten}`);
    alert(`Đã mở khóa. ${b.hoTen || "Em"} vào mục Bài được giao để ${lamLai ? "làm lại" : "làm tiếp"}.`); if (location.hash.startsWith("#/bang-diem")) hienManHinh();
  } catch (e) { alert(loiTk(e)); }
}
const LY_DO_KHOA = { "roi-app": "bị khóa vì rời app đủ số lần", "gv-thu": "do giáo viên thu", "het-gio": "hết giờ" };
async function thuBai(idDe, uid) {
  try {
    const ref = fbDb.collection("baiNop").doc(`${idDe}_${uid}`), b0 = (await ref.get()).data();
    if (!b0) return alert("Không tìm thấy bài của em này.");
    if (b0.daNop) return alert(`Em này đã nộp bài lúc ${gioVN(b0.nopLuc)} (${LY_DO_KHOA[b0.lyDo] || "tự bấm nộp"}), không cần thu. Hãy tải lại màn hình để xem số liệu mới nhất.`);
    const xong0 = b0.chon.filter(x => x !== null).length;
    if (!confirm(`Thu bài của ${b0.hoTen || "học sinh này"} ngay?\n\nMáy chủ đang ghi ${xong0}/${b0.cau.length} câu (cập nhật ${tdTruoc(b0.capNhat || 0)}). Bài được chấm theo những câu đã ghi này.`)) return;
    await fbDb.runTransaction(async tx => {   // đọc lại ngay lúc ghi: nếu em vừa nộp xong thì không đè lên
      const b = (await tx.get(ref)).data();
      if (b.daNop) throw new Error(`Em này vừa tự nộp bài lúc ${gioVN(b.nopLuc)}. Không thu nữa.`);
      tx.update(ref, { daNop: true, nopLuc: Date.now(), lyDo: "gv-thu", thuLuc: Date.now(), soCauLucThu: b.chon.filter(x => x !== null).length });
    });
    ghiNhatKy("thu-bai", `${xong0}/${b0.cau.length} câu`, `${idDe}_${uid}`);
  } catch (e) { alert(loiTk(e)); }
}

/* ---------- Chống gian lận khi đang làm bài được giao ---------- */
function vaoToanManHinh() { try { document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); } catch {} }
function thoatDangThi() {
  document.body.classList.remove("dang-thi"); document.getElementById("hinh-mo")?.remove(); document.getElementById("canh-bao-roi")?.remove();
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}
function batDangThi() {
  if (document.body.classList.contains("dang-thi")) return;
  document.body.classList.add("dang-thi"); setTimeout(ghiNenVP, 1500);   // mốc kích thước để nhận ra chia màn hình
  const chu = `${tk.hoSo?.hoTen || ""} · ${tk.hoSo?.maHS || tk.user?.email || ""}`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='260' height='150'><text x='10' y='90' transform='rotate(-25 130 75)' font-family='sans-serif' font-size='15' fill='rgba(120,120,140,0.16)'>${hoa(chu)}</text></svg>`;
  const mo = document.createElement("div"); mo.id = "hinh-mo";
  mo.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  document.body.append(mo);
}
let roiLuc = 0, roiLoai = "";
const LOAI_ROI = { "chia-man-hinh": "Chia màn hình / dùng nhiều ứng dụng cùng lúc", "roi-app": "Rời app / về màn hình chính / khóa máy", "mat-tieu-diem": "Bấm ra ngoài (chia màn hình, thông báo, bong bóng chat)",
  "toan-man-hinh": "Thoát toàn màn hình", "mo-lai": "Tắt app rồi mở lại" };
const moTaRoi = r => `${gioVN(r.luc).split(" ")[0]} · ${LOAI_ROI[r.loai] || "Rời bài làm"} · ${r.giay} giây`;
let hen_roi = 0;
function batDauRoi(loai = "mat-tieu-diem", luc = Date.now()) {
  if (!giamSat()) return;
  if (!roiLuc) {
    roiLuc = luc; roiLoai = loai;
    // báo ngay lên máy chủ để giáo viên thấy tức thời (không đợi em quay lại)
    clearTimeout(hen_roi);
    hen_roi = setTimeout(() => { try { if (roiLuc && fbDb && tk.user && baiLam?.giao?.id) refBai(baiLam.giao.id).update({ dangRoi: { luc: roiLuc, loai: roiLoai } }).catch(() => {}); } catch {} }, 1200);
  } else if (loai === "roi-app" && roiLoai === "mat-tieu-diem") roiLoai = loai;
}
function ketThucRoi() {
  clearTimeout(hen_roi);
  if (!roiLuc || !giamSat()) { roiLuc = 0; return; }
  const giay = Math.round((Date.now() - roiLuc) / 1000); roiLuc = 0;
  if (giay < 1) return;
  const g = baiLam.giao; g.roi.push({ luc: Date.now(), giay, loai: roiLoai }); luuBaiLam();
  if (g.roi.length >= Math.max(1, g.soLanRoi)) {   // rời đủ số lần (mặc định 3) mới khóa; các lần trước chỉ cảnh báo
    g.lyDo = "roi-app"; baiLam.ketThuc = Date.now(); luuBaiLam(); thoatDangThi();
    location.hash = "#/ket-qua";
    setTimeout(() => alert(`Em đã rời bài làm ${g.roi.length} lần. Bài bị khóa và tự động nộp. Nếu có lí do chính đáng, em trao đổi với giáo viên.`), 50); return;
  }
  dongBoBai(); canhBaoRoi(g.roi.length, g.soLanRoi, giay);
}
function canhBaoRoi(lan, toiDa, giay) {
  document.getElementById("canh-bao-roi")?.remove();
  const o = document.createElement("div"); o.id = "canh-bao-roi";
  o.innerHTML = `<div><b>⚠️ Em đã rời bài làm</b><p>Lần ${lan}/${toiDa} · ${giay} giây.<br>Giáo viên đã được báo ngay. Rời đủ ${toiDa} lần bài sẽ bị khóa và tự nộp (còn ${Math.max(0, toiDa - lan)} lần).</p>
    <button class="btn full" onclick="this.closest('#canh-bao-roi').remove();vaoToanManHinh()">Tiếp tục làm bài</button></div>`;
  o.addEventListener("click", e => { if (e.target === o) o.remove(); });
  document.body.append(o);
}
document.addEventListener("visibilitychange", () => document.hidden ? batDauRoi("roi-app") : ketThucRoi());
/* Chỉ tính vi phạm khi THẬT SỰ rời bài: thoát app (ẩn trang), chia màn hình / nhiều cửa sổ, hoặc mất tiêu điểm kéo dài.
   Cuộc gọi đến, thông báo, kéo thanh trạng thái, bàn phím… làm app mất tiêu điểm chốc lát nhưng em vẫn ở trong bài → KHÔNG báo. */
const NGUONG_MAT_TIEU_DIEM = 15000;   // ms: mất tiêu điểm liên tục quá ngưỡng này (khi app vẫn hiện) mới coi là đang dùng cửa sổ khác
let henBlur = 0, nenVP = null;
window.addEventListener("blur", () => { clearTimeout(henBlur); const luc = Date.now(); henBlur = setTimeout(() => { if (!document.hidden && !document.hasFocus()) batDauRoi("mat-tieu-diem", luc); }, NGUONG_MAT_TIEU_DIEM); });
window.addEventListener("focus", () => { clearTimeout(henBlur); if (!document.hidden) ketThucRoi(); });
const ghiNenVP = () => { nenVP = { w: innerWidth, h: innerHeight }; };
window.addEventListener("orientationchange", () => setTimeout(ghiNenVP, 600));
window.addEventListener("resize", () => {   // chia màn hình: vùng hiển thị của app co lại (không có ô nhập liệu nào đang mở bàn phím)
  if (!giamSat()) return;
  if (!nenVP || (innerWidth > innerHeight) !== (nenVP.w > nenVP.h)) return ghiNenVP();   // xoay ngang / dọc: lấy lại mốc
  const nho = innerHeight < nenVP.h * 0.72 || innerWidth < nenVP.w * 0.72, nhap = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
  if (nho && !nhap) batDauRoi("chia-man-hinh"); else if (!nho && roiLoai === "chia-man-hinh" && roiLuc) ketThucRoi();
});
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && giamSat() && location.hash.startsWith("#/lam-bai")) { batDauRoi("toan-man-hinh"); setTimeout(ketThucRoi, 300); } });
["copy", "cut", "contextmenu", "selectstart"].forEach(ev => document.addEventListener(ev, e => { if (document.body.classList.contains("dang-thi")) e.preventDefault(); }));

// Điều hướng: đang làm bài được giao thì chỉ ở màn làm bài; nộp xong thì gửi lên máy chủ
function kiemTraGiao() {
  const duong = location.hash.slice(1).split("?")[0] || "/";
  if (giamSat()) {
    if (duong !== "/lam-bai" && duong !== "/doi-mat-khau") { location.hash = "#/lam-bai"; return; }
    batDangThi();
  } else if (dangGiao()) {
    thoatDangThi();   // bài tập không giám sát: được thoát ra xem lí thuyết, quay lại làm tiếp
  } else {
    thoatDangThi();
    if (baiLam?.giao?.id && baiLam.ketThuc && !baiLam.giao.daGui && tk.user) guiBaiGiao();
  }
}
window.addEventListener("hashchange", kiemTraGiao);
// Mở lại app giữa chừng bài được giao: tính là một lần rời app
if (giamSat()) { roiLuc = Date.now() - 1000; roiLoai = "mo-lai"; }

/* ---------- Phân quyền xem: học sinh và khách chỉ xem lí thuyết (+ tra cứu bảng) và bài được giao ----------
   Ngân hàng câu hỏi, bài tập, luyện tập, tạo đề chỉ dành cho giáo viên / QTV. */
const LA_MUC_GV = d => /^\/(bai-tap|luyen-tap|kho|tao-de|chon-cau|chon-dang|ngan-hang-de|de|giao-de|da-giao|bang-diem|theo-doi|nhap-lop|kho-de-thi)(\/|$)/.test(d) || ((d === "/lam-bai" || d === "/ket-qua") && !baiLam?.giao);
// Các mục cần kho câu hỏi đã mở khóa trên máy này
const CAN_KHO = d => /^\/(bai-tap|luyen-tap|kho|tao-de|chon-cau|chon-dang|ngan-hang-de|de|giao-de)(\/|$)/.test(d) || ((d === "/lam-bai" || d === "/ket-qua") && !baiLam?.giao);
const duocVao = d => (!LA_MUC_GV(d) || laGVtk()) && (!CAN_KHO(d) || KHO_KHOA.mo);
Object.keys(MAN_HINH).forEach(d => {
  if (!LA_MUC_GV(d) && d !== "/lam-bai" && d !== "/ket-qua") return;
  const m = MAN_HINH[d], veGoc = m.ve, sauGoc = m.sauKhiVe;
  m.ve = () => (tk.dangTai || (fbAuth && !tk.san)) ? `<div class="trong">Đang kiểm tra đăng nhập…</div>` : duocVao(d) ? veGoc() : LA_MUC_GV(d) && !laGVtk() ? `<div class="trong">🔒 Mục này dành cho giáo viên.<br>Học sinh xem Lí thuyết và làm bài được giao.<br><br>
    <a class="btn" href="#/ly-thuyet">Xem lí thuyết</a> ${tk.user ? "" : `<a class="btn phu" href="#/tai-khoan">Đăng nhập</a>`}</div>` : oMoKho();
  if (sauGoc) m.sauKhiVe = () => { if (duocVao(d)) return sauGoc(); };
  if (m.lamBai) Object.defineProperty(m, "lamBai", { get: () => duocVao(d) });
  if (m.khoChuong) { const kc = m.khoChuong; Object.defineProperty(m, "khoChuong", { get: () => duocVao(d) ? kc : null }); }
});
MAN_HINH["/kho-cau-hoi"] = { tieuDe: "Kho câu hỏi", manHinhCon: true, ve: () => !laGVtk() ? `<div class="trong">Chỉ giáo viên mới mở được kho.</div>` : !KHO_KHOA.mo ? oMoKho() : `
  <div class="the-trang"><b>🔓 Kho đã mở trên máy này</b><p class="ghi-chu">${NGAN_HANG.length} câu trắc nghiệm · ${CHUONG.reduce((t, c) => t + c.baiTap.length, 0)} bài tự luận</p></div>
  <a class="the-luyen" href="#/kho"><span class="o-icon">📚</span><span class="text"><b>Ngân hàng câu hỏi</b><small>Xem theo chương, lọc mức độ, dạng; xem đáp án và lời giải</small></span><span class="chevron">›</span></a>
  <a class="the-luyen the-kho" href="#/tao-de"><span class="o-icon">📝</span><span class="text"><b>Tạo đề kiểm tra</b><small>Chọn câu, tạo mã đề, in, giao cho lớp</small></span><span class="chevron">›</span></a>
  <a class="the-luyen the-kho" href="#/ngan-hang-de"><span class="o-icon">🗂️</span><span class="text"><b>Ngân hàng đề thi</b><small>Đề đã soạn theo chủ đề, dùng lại cho các lần sau</small></span><span class="chevron">›</span></a>
  <a class="the-luyen the-kho" href="#/bai-tap"><span class="o-icon">✏️</span><span class="text"><b>Bài tập và luyện tập</b><small>Bài tự luận theo chương, luyện trắc nghiệm</small></span><span class="chevron">›</span></a>
  <button class="btn full phu" onclick="khoaKhoTrenMay()">🔒 Khóa kho trên máy này (khi dùng máy chung)</button>` };
// Thẻ "Lớp học" to, nằm giữa trang chủ của giáo viên (số liệu lấy từ bản tính gần nhất, nếu có)
function theLopHocTrangChu() {
  const kq = typeof docKQ === "function" ? docKQ() : null, ds = kq && kq.uid === tk.user?.uid ? kq.ds : null;
  const sv = ds ? ds.reduce((t, k) => t + k.siSo, 0) : 0, tb = ds ? ds.filter(k => k.tb != null) : [];
  const dong = ds ? `${ds.length} lớp · ${sv} sinh viên${tb.length ? " · TB " + diemVN(Math.round(tb.reduce((t, k) => t + k.tb, 0) / tb.length * 100) / 100) : ""}` : "Thêm sinh viên · giao bài · xem kết quả từng lớp";
  return `<a href="#/lop-hoc" class="tc-lop"><img class="bieu-tuong" src="anh/3d/lop-hoc.webp" alt=""><span class="text"><small>Quản lý</small><b>Lớp học</b><em>${dong}</em></span><span class="mui">›</span></a>`;
}
// Trang chủ theo vai trò: GV có thẻ Lớp học ở đầu và các ô soạn đề; HS có Bài được giao
function theCanhBaoHoc() {   // SV: nhắc nhở do GV bấm “Báo động” (thống kê dạng bài); đóng bằng “Đã hiểu” (nhớ theo máy)
  const c = tk.hoSo?.canhBaoHoc; if (!c || laGVtk()) return "";
  try { if (localStorage.getItem("cb-hoc-xem") === String(c.luc)) return ""; } catch {}
  return `<div class="the-trang tk-canh-bao"><b>🚨 Thầy/cô nhắc: cần ôn thêm</b>
    <p>${hoa(c.boi || "Giáo viên")} thấy kết quả gần đây${c.lop ? " (" + hoa(c.lop) + ")" : ""}${c.tl >= 0 ? " chỉ đạt khoảng " + c.tl + "% câu đúng" : " chưa tốt"}.${c.dang?.length ? " Các phần cần ôn:" : ""}</p>
    ${c.dang?.length ? `<ul>${c.dang.map(d => `<li>${hoa(d)}</li>`).join("")}</ul>` : ""}${c.ghiChu ? `<p class="tk-loi-nhan">“${hoa(c.ghiChu)}”</p>` : ""}
    <div class="nut-hang"><a class="btn" href="#/luyen-tap">Luyện tập ngay</a><button class="btn phu" onclick="try{localStorage.setItem('cb-hoc-xem','${c.luc}')}catch{};hienManHinh()">Đã hiểu</button></div></div>`;
}
function theDauTrangChu() { return theGyPhanHoi() + (laGVtk() ? theLopHocTrangChu() : theCanhBaoHoc()); }
const oTrangChuKhach = oTrangChu;
oTrangChu = () => laGVtk() ? [["#/tao-de", "tao-de", "Tạo đề", "Soạn & in đề"], [KHO_KHOA.mo ? "#/kho" : "#/kho-cau-hoi", "luu", "Ngân hàng", "Câu hỏi"],
    ["#/ngan-hang-de", "luyen-tap", "Đề đã soạn", "Dùng lại"], ["#/ly-thuyet", "ly-thuyet", "Lí thuyết", "15 chương"],
    ["#/tra-cuu", "tra-cuu", "Tra cứu", "Bảng hằng số"], ["#/cong-cu", "may-tinh", "Máy tính", "Tính nhanh"],
    ["#/kho-de-thi", "luu", "Kho đề thi", "Cuối kì các năm"]]
  : tk.user ? [["#/bai-duoc-giao", "luyen-tap", "Bài được giao", "Làm bài"], ["#/ly-thuyet", "ly-thuyet", "Lí thuyết", "15 chương"],
    ["#/tra-cuu", "tra-cuu", "Tra cứu", "Bảng hằng số"], ["#/cong-cu", "may-tinh", "Máy tính", "Tính nhanh"],
    ["#/gop-y", "gop-y", "Góp ý", "Ý tưởng mới"], ["#/tai-khoan", "tai-khoan", "Tài khoản", "Hồ sơ"]]
  : oTrangChuKhach();
const capNhatQuyen = () => document.body.classList.toggle("la-gv", laGVtk());
if (fbAuth) { fbAuth.onAuthStateChanged(() => { capNhatQuyen(); hienManHinh(); }); window.addEventListener("tk-san", () => { capNhatQuyen(); hienManHinh(); }); }   // tk-san: hồ sơ đã tải xong → vẽ lại đúng theo vai trò
capNhatQuyen();


/* ---------- Góp ý cho app: mọi người dùng gửi ý tưởng để hoàn thiện app ----------
   Gửi lên Firestore (collection baoLoi, loai "gop-y": người đã đăng nhập tạo được, GV / QTV đọc được);
   khách hoặc khi lỗi mạng thì chia sẻ qua Zalo / Messenger / email. */
const KIEU_GOP_Y = [["y-tuong", "💡 Ý tưởng mới"], ["loi", "🐞 Gặp lỗi"], ["giao-dien", "🎨 Giao diện khó dùng"], ["khac", "💬 Khác"]];
MAN_HINH["/gop-y"] = {
  tieuDe: "Góp ý cho app",
  manHinhCon: true,
  ve: () => `<p class="ghi-chu">Bạn thấy app cần thêm gì, sửa gì cho dễ dùng hơn? Mọi ý kiến đều được đọc và cân nhắc để hoàn thiện app.</p>
    <div class="the-trang form-tk">
      <div class="chon-loi gop-y-kieu">${KIEU_GOP_Y.map(([v, t], k) => `<label><input type="radio" name="gy-kieu" value="${v}" ${k ? "" : "checked"}><span>${t}</span></label>`).join("")}</div>
      <label>Nội dung góp ý<textarea id="gy-nd" rows="6" maxlength="1500" placeholder="Ví dụ: Em muốn có thêm… / Phần … khó dùng vì… / Khi bấm … thì bị lỗi…"></textarea></label>
      <label>Tên hoặc cách liên hệ (không bắt buộc)<input id="gy-ten" maxlength="100" value="${hoa(tk.hoSo?.hoTen || "")}" autocomplete="off"></label>
      <p class="loi-tk" id="gy-loi"></p>
      <button class="btn full" onclick="guiGopY()">📨 Gửi góp ý</button>
      <p class="ghi-chu">${tk.user ? "Góp ý được gửi thẳng cho người phát triển." : "Bạn chưa đăng nhập nên góp ý sẽ được gửi qua Zalo, Messenger hoặc email bằng menu chia sẻ."} Hoặc liên hệ trực tiếp <a href="tel:0912995778">0912 995 778</a>.</p></div>
    <div id="gy-cua-toi"></div><div id="vung-gy"></div>`,
  sauKhiVe: async () => {
    gyVeCuaToi(true);   // góp ý của chính mình + phản hồi (mở màn này = đã đọc)
    const v = document.getElementById("vung-gy"); if (!v || !laGVtk()) return;
    try {
      const ds = (await fbDb.collection("baoLoi").where("loai", "==", "gop-y").get()).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.luc - a.luc).slice(0, 60);
      GYL.ds = ds; gyVeHop(); return;
    } catch (e) { v.innerHTML = ""; }
  },
};
async function guiGopY() {
  const nd = (document.getElementById("gy-nd")?.value || "").trim(), ten = (document.getElementById("gy-ten")?.value || "").trim(), loi = document.getElementById("gy-loi");
  const kieu = document.querySelector('input[name="gy-kieu"]:checked')?.value || "khac";
  if (nd.length < 10) { loi.textContent = "Hãy viết rõ hơn một chút (ít nhất 10 kí tự)."; return; }
  loi.textContent = "Đang gửi…";
  if (tk.user && fbDb) {
    try {
      await fbDb.collection("baoLoi").add({ loai: "gop-y", kieu, noiDung: nd, ten, uid: tk.user.uid, vaiTro: tk.hoSo?.vaiTro || "", banApp: BAN_APP, luc: Date.now() });
      document.getElementById("gy-nd").value = ""; loi.textContent = ""; return alert("Cảm ơn bạn! Góp ý đã được gửi tới người phát triển.");
    } catch (e) { console.warn("góp ý", e); }
  }
  const text = `GÓP Ý APP HÓA PHÂN TÍCH (${BAN_APP})\n${(KIEU_GOP_Y.find(k => k[0] === kieu) || [])[1] || ""}\n\n${nd}${ten ? "\n\nTừ: " + ten : ""}`;
  loi.textContent = "";
  try { if (navigator.share) return await navigator.share({ title: "Góp ý Hóa phân tích", text }); } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); alert("Đã chép nội dung góp ý. Dán vào Zalo/Messenger rồi gửi cho Phạm Ngọc (0912 995 778)."); }
  catch { prompt("Chép nội dung dưới đây để gửi:", text); }
}


/* ---------- Trả lời góp ý: GV trả lời ngay trong màn Góp ý, câu trả lời hiện ở app người hỏi ----------
   baoLoi/{id}.traLoi (≤1000), traLuc, traBoi. SV đọc được góp ý của chính mình (luật baoLoi); nghe realtime để báo
   “có phản hồi mới” (toast + thẻ đầu trang chủ + chấm đỏ ở tab Tài khoản). Đã đọc nhớ theo máy: localStorage gy-da-doc {id: traLuc}. */
const GY = { ds: [], huy: null }, GYL = { ds: [], loc: "chua" };
const gyDaDoc = () => { try { return JSON.parse(localStorage.getItem("gy-da-doc") || "{}"); } catch { return {}; } };
const gyMoi = () => { const d = gyDaDoc(); return GY.ds.filter(g => g.traLoi && d[g.id] !== g.traLuc); };
const gyDanhDauDaDoc = () => { try { const d = gyDaDoc(); GY.ds.forEach(g => { if (g.traLoi) d[g.id] = g.traLuc; }); localStorage.setItem("gy-da-doc", JSON.stringify(d)); } catch {} document.body.classList.remove("co-phan-hoi"); };
const gyCat = (t, n) => { t = String(t || ""); return t.length > n ? t.slice(0, n).trim() + "…" : t; };
function gyTheoDoi() {
  GY.huy?.(); GY.huy = null; GY.ds = []; document.body.classList.remove("co-phan-hoi");
  if (!tk.user || !fbDb) return;
  let dau = true;
  GY.huy = fbDb.collection("baoLoi").where("uid", "==", tk.user.uid).where("loai", "==", "gop-y").onSnapshot(snap => {
    const truoc = new Set(gyMoi().map(g => g.id + g.traLuc));
    GY.ds = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.luc - a.luc);
    const moi = gyMoi(), tren = location.hash === "#/gop-y";
    document.body.classList.toggle("co-phan-hoi", moi.length > 0 && !tren);
    if (!dau && !tren) { const them = moi.filter(g => !truoc.has(g.id + g.traLuc)); if (them.length) gyToast(them[0]); }
    dau = false;
    if (tren) gyVeCuaToi(true); else if ((location.hash || "#/") === "#/") hienManHinh();
  }, e => console.warn("phản hồi góp ý", e));
}
function gyToast(g) {
  document.getElementById("gy-toast")?.remove();
  const o = document.createElement("a"); o.id = "gy-toast"; o.className = "gy-toast"; o.href = "#/gop-y";
  o.innerHTML = `<b>💬 Có phản hồi cho góp ý của bạn</b><span>${hoa(gyCat(g.traLoi, 90))}</span>`; o.onclick = () => o.remove();
  document.body.append(o); setTimeout(() => o.remove(), 9000);
}
function theGyPhanHoi() {
  const moi = gyMoi(); if (!moi.length) return "";
  return moi.slice(0, 2).map(g => `<div class="the-trang gy-phan-hoi"><b>💬 Phản hồi góp ý của bạn</b>
    <small>Bạn hỏi: “${hoa(gyCat(g.noiDung, 70))}”</small><div class="gy-bong">${hoa(gyCat(g.traLoi, 220))}<small>— ${hoa(g.traBoi || "Người phát triển")}</small></div>
    <div class="nut-hang"><a class="btn" href="#/gop-y">Xem đầy đủ</a><button class="btn phu" onclick="gyDocXong()">Đã đọc</button></div></div>`).join("");
}
function gyDocXong() { gyDanhDauDaDoc(); hienManHinh(); }
function gyVeCuaToi(danhDau) {
  const o = document.getElementById("gy-cua-toi"); if (!o) return;
  if (!tk.user || !GY.ds.length) { o.innerHTML = ""; return; }
  const moi = new Set(gyMoi().map(g => g.id));
  o.innerHTML = `<h2>Góp ý của bạn (${GY.ds.length})</h2>` + GY.ds.map(g => `<div class="the-trang gop-y-the"><small class="ghi-chu">${(KIEU_GOP_Y.find(k => k[0] === g.kieu) || KIEU_GOP_Y[3])[1]} · ${gioVN(g.luc)}</small><p>${hoa(g.noiDung)}</p>
    ${g.traLoi ? `<div class="gy-bong ${moi.has(g.id) ? "moi" : ""}">${moi.has(g.id) ? '<em class="gy-nhan-moi">Mới</em>' : ""}${hoa(g.traLoi)}<small>— ${hoa(g.traBoi || "Người phát triển")} · ${gioVN(g.traLuc)}</small></div>` : `<span class="gy-cho">⏳ Chưa có phản hồi</span>`}</div>`).join("");
  if (danhDau) gyDanhDauDaDoc();
}
/* hộp thư của GV: lọc chưa / đã trả lời, trả lời ngay dưới từng góp ý */
function gyVeHop() {
  const v = document.getElementById("vung-gy"); if (!v) return;
  const chua = GYL.ds.filter(g => !g.traLoi).length, ds = GYL.ds.filter(g => GYL.loc === "tat" || (GYL.loc === "chua" ? !g.traLoi : g.traLoi));
  v.innerHTML = `<h2>Hộp thư góp ý (${GYL.ds.length})</h2><div class="chip-hang">${[["chua", `⏳ Chưa trả lời ${chua}`], ["da", `✅ Đã trả lời ${GYL.ds.length - chua}`], ["tat", "Tất cả"]].map(([k, t]) => `<button class="chip-nhanh ${GYL.loc === k ? "chon" : ""}" onclick="GYL.loc='${k}';gyVeHop()">${t}</button>`).join("")}</div>`
    + (ds.map(g => `<div class="the-trang gop-y-the"><small class="ghi-chu">${(KIEU_GOP_Y.find(k => k[0] === g.kieu) || KIEU_GOP_Y[3])[1]} · ${hoa(g.ten || "ẩn danh")}${g.vaiTro ? " (" + hoa(g.vaiTro) + ")" : ""} · ${gioVN(g.luc)}</small><p>${hoa(g.noiDung)}</p>
      ${g.traLoi ? `<div class="gy-bong">${hoa(g.traLoi)}<small>— ${hoa(g.traBoi || "")} · ${gioVN(g.traLuc)} · <a class="lien-ket" onclick="document.getElementById('gy-sua-${g.id}').hidden=false;this.parentNode.parentNode.hidden=true">sửa</a></small></div>` : ""}
      <div class="gy-soan" id="gy-sua-${g.id}" ${g.traLoi ? "hidden" : ""}>${g.uid ? `<textarea id="gy-tl-${g.id}" rows="3" maxlength="1000" placeholder="Viết câu trả lời — người hỏi sẽ thấy ngay trên app của họ">${hoa(g.traLoi || "")}</textarea><button class="btn nho" onclick="gyTraLoi('${g.id}')">📨 Gửi trả lời</button>` : `<small class="ghi-chu">Góp ý ẩn danh/khách (gửi qua Zalo…) nên không trả lời trong app được.</small>`}</div></div>`).join("") || `<div class="trong">Không có góp ý nào ở mục này.</div>`);
}
async function gyTraLoi(id) {
  const nd = (document.getElementById("gy-tl-" + id)?.value || "").trim(); if (nd.length < 2) return alert("Hãy viết câu trả lời.");
  try {
    const cap = { traLoi: nd.slice(0, 1000), traLuc: Date.now(), traBoi: String(tk.hoSo?.hoTen || "Giáo viên").slice(0, 60) };
    await fbDb.collection("baoLoi").doc(id).update(cap);
    Object.assign(GYL.ds.find(g => g.id === id) || {}, cap); if (typeof ghiNhatKy === "function") ghiNhatKy("tra-loi-gop-y", gyCat(nd, 80), id);
    gyVeHop();
  } catch (e) { alert(loiTk(e)); }
}

/* ---------- Lối vào: thẻ trong Tài khoản, huy hiệu ở trang chủ ---------- */
const veTkGoc = MAN_HINH["/tai-khoan"].ve;
MAN_HINH["/tai-khoan"].ve = () => {
  let h = veTkGoc();
  const the = (href, icon, ten, mo) => `<a class="the-luyen" href="${href}"><span class="o-icon">${icon}</span><span class="text"><b>${ten}</b><small>${mo}</small></span><span class="chevron">›</span></a>`;
  if (laHStk()) h = h.replace(`<a class="the-luyen the-kho" href="#/doi-mat-khau">`, the("#/bai-duoc-giao", "📝", "Bài được giao", "Bài kiểm tra giáo viên giao cho lớp") + `<a class="the-luyen the-kho" href="#/doi-mat-khau">`);
  if (laGVtk()) h = h.replace(`<a class="the-luyen the-kho" href="#/doi-mat-khau">`, the("#/da-giao", "📤", "Bài đã giao và bảng điểm", "Theo dõi học sinh làm bài, tải bảng điểm")
    + (KHO_KHOA.mo ? the("#/kho", "📚", "Ngân hàng câu hỏi", `${NGAN_HANG.length} câu theo 15 chương · xem đề, đáp án, lời giải`) + the("#/ngan-hang-de", "🗂️", "Ngân hàng đề thi", "Đề đã soạn theo chủ đề, dùng lại cho các lần sau")
      : the("#/kho-cau-hoi", "🔐", "Mở kho câu hỏi", "Nhập mật khẩu kho để xem ngân hàng câu hỏi, tạo đề, bài tập"))
    + `<a class="the-luyen the-kho" href="#/doi-mat-khau">`);
  if (laQtvTk() && Date.now() - luuLanSaoLuu() > 7 * 864e5) h = `<a class="the-trang canh-bao-cu" href="#/quan-tri" style="display:block;text-decoration:none;color:inherit">💾 ${luuLanSaoLuu() ? "Đã hơn 7 ngày chưa sao lưu dữ liệu." : "Bạn chưa sao lưu dữ liệu lần nào."} Bấm để vào Quản trị → Cài đặt → Sao lưu.</a>` + h;
  h += the("#/gop-y", "💡", "Góp ý cho app", "Ý tưởng, chỗ khó dùng, lỗi gặp phải — để app ngày càng hoàn thiện");
  return h + `<p class="ghi-chu" style="text-align:center">Phiên bản app: ${BAN_APP}${tk.hoSo ? ` · vai trò: ${VAI_TRO[tk.hoSo.vaiTro] || "?"}` : ""}${laGVtk() ? ` · kho: ${KHO_KHOA.mo ? "đã mở" : "khóa"}` : ""}</p>`
    + khungNhaPhatTrien();
};
async function ganHuyHieuTrangChu() {
  const canh = document.querySelector(".tc-canh"); if (!canh || !tk.user) return;
  let html = "";
  if (laHStk()) {
    try {
      const bg = Date.now(), ds = await taiBaiGiaoHS();
      const n = ds.filter(d => bg >= d.moLuc && bg <= d.dongLuc && !d.bai?.daNop).length;
      html = `<a class="huy-hieu-tc" href="#/bai-duoc-giao"><img src="anh/3d/luyen-tap.webp" alt="">${n ? `<b>${n}</b> bài đang mở` : "Bài được giao"}</a>`;
    } catch { return; }
  } else if (laGVtk()) {
    const kq = typeof docKQ === "function" ? docKQ() : null, ok = kq && kq.uid === tk.user.uid;
    const tomTat = ok ? kq.ds.filter(k => k.tb != null).slice(0, 2).map(k => `${hoa(k.ten)}: TB ${diemVN(k.tb)}${k.nopRate != null ? " · nộp " + k.nopRate + "%" : ""}`).join(" | ") : "";
    html = `<a class="huy-hieu-tc" href="#/da-giao"><img src="anh/3d/chia-se.webp" alt="">Bài đã giao</a>`;
    if ((!ok || Date.now() - kq.luc > 900000) && typeof taiKetQuaTatCa === "function" && !ganHuyHieuTrangChu.dangTai) {   // làm mới ngầm rồi vẽ lại
      ganHuyHieuTrangChu.dangTai = true;
      taiKetQuaTatCa().then(() => ganHuyHieuTrangChu()).catch(() => {}).finally(() => { setTimeout(() => (ganHuyHieuTrangChu.dangTai = false), 60000); });
    }
  }
  canh.innerHTML = html;
}
window.addEventListener("hashchange", () => { if ((location.hash || "#/") === "#/" || location.hash === "") ganHuyHieuTrangChu(); });
if (fbAuth) window.addEventListener("tk-san", () => { ganHuyHieuTrangChu(); kiemTraGiao(); gyTheoDoi(); });
kiemTraGiao();
if (["/giao-de", "/da-giao", "/bang-diem", "/bai-duoc-giao"].includes(location.hash.slice(1).split("?")[0])) hienManHinh();
