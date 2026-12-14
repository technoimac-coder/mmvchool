import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { VehicleBooking } from '../types';

type Props = {
  booking: VehicleBooking;
  requesterPosition?: string;
  vehicleName: string;
  plate?: string;
  driverName: string;
  driverPhone?: string;
  reviewerName?: string;
};

const months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

function dateParts(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match || !months[Number(match[2]) - 1]) return ['', '', ''];
  const year = Number(match[1]);
  return [String(Number(match[3])), months[Number(match[2]) - 1], String(year < 2400 ? year + 543 : year)];
}

function Blank({ children, width = '8ch' }: { children?: ReactNode; width?: string }) {
  return <span className="vehicle-memo-blank" style={{ minWidth: width }}>{children || <span className="vehicle-memo-empty" aria-hidden="true">&nbsp;</span>}</span>;
}

export function VehicleRequestMemo({ booking, requesterPosition, vehicleName, plate, driverName, driverPhone, reviewerName }: Props) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const measure = () => setPreviewScale(Math.min(1, preview.clientWidth / (210 * 96 / 25)));
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    measure();
    return () => observer.disconnect();
  }, []);

  const [createdDay, createdMonth, createdYear] = dateParts(booking.createdAt);
  const [startDay, startMonth, startYear] = dateParts(booking.startDate);
  const [endDay, endMonth, endYear] = dateParts(booking.endDate);
  const purposes = ['ไปติดต่อประสานงานราชการ', 'ประชุม', 'อบรม / สัมมนา'];
  const purpose = booking.purpose.trim();
  const purposeIndex = purposes.findIndex((label, index) =>
    index === 2 ? /^(อบรม|สัมมนา)/.test(purpose) : purpose.startsWith(label));
  const teachers = (booking.teachersList ?? []).filter(name => name.trim());
  const students = (booking.studentsList ?? []).filter(name => name.trim());
  const passengers = [...teachers.map(name => name.trim()), ...students.map(name => name.trim())];
  const knownPassengerCounts = passengers.length === booking.passengerCount;

  return (
    <div ref={previewRef} className="vehicle-memo-preview">
    <article className="vehicle-request-memo" lang="th" style={{ zoom: previewScale }}>
      <style>{`
        @font-face{font-family:VehicleSarabun;src:url('/fonts/th-sarabun-psk-regular.ttf') format('truetype');font-weight:400}
        @font-face{font-family:VehicleSarabun;src:url('/fonts/th-sarabun-psk-bold.ttf') format('truetype');font-weight:700}
        .vehicle-memo-preview{width:100%;display:flex;justify-content:center}
        .vehicle-request-memo{box-sizing:border-box;flex:none;width:210mm;min-height:297mm;padding:10mm 18mm 8mm;font:14pt/1.28 VehicleSarabun,Tahoma,sans-serif;color:#111;background:#fff;overflow-wrap:anywhere;box-shadow:0 12px 28px #0003}
        .vehicle-request-memo h2{font-size:26pt;font-weight:700}
        .vehicle-memo-passengers{border-bottom:1px dotted #444;box-decoration-break:clone;-webkit-box-decoration-break:clone}
        .vehicle-request-memo p{margin:0 0 1.25mm}
        .vehicle-memo-blank{display:inline-block;max-width:100%;border-bottom:1px dotted #444;padding:0 .2em}
        .vehicle-memo-blank:has(> .vehicle-memo-empty){display:inline-block}
        .vehicle-memo-signatures{margin:4mm 0 0 auto;width:min(100%,90mm);text-align:center;break-inside:avoid}
        .vehicle-memo-signatures p{margin-bottom:1mm}
        .vehicle-memo-signatures div+div{margin-top:5mm}
        .vehicle-memo-empty{display:inline-block}
        @media print{
          @page{size:A4 portrait;margin:10mm 18mm 8mm}
          html,body{margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important}
          body:has(> .vehicle-memo-overlay) > :not(.vehicle-memo-overlay){display:none!important}
          .vehicle-memo-overlay,.vehicle-memo-dialog{position:static!important;display:block!important;width:auto!important;max-width:none!important;height:auto!important;max-height:none!important;margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important;box-shadow:none!important;border:0!important}
          .vehicle-memo-toolbar{display:none!important}
          .vehicle-memo-preview{display:block!important}.vehicle-request-memo{zoom:1!important;width:auto!important;min-height:0!important;margin:0!important;padding:0!important;box-shadow:none!important}
        }
      `}</style>
      <header className="mb-3 border-b border-black pb-2">
        <div className="relative mb-2 flex min-h-16 items-center justify-center">
          <img src="/school-logo.png" alt="ตราโรงเรียนมกุฎเมืองราชวิทยาลัย" className="absolute left-0 h-14 w-14 object-contain" />
          <h2 className="text-center text-[26pt] font-bold leading-none">บันทึกข้อความ</h2>
        </div>
        <p><strong>ส่วนราชการ</strong> โรงเรียนมกุฎเมืองราชวิทยาลัย</p>
        <p><strong>ที่</strong> <Blank width="16ch">{booking.approvalLetterNo?.trim()}</Blank>
          {' '}<strong>วันที่</strong> <Blank>{[createdDay, createdMonth, createdYear].filter(Boolean).join(' ')}</Blank></p>
        <p className="!mb-0"><strong>เรื่อง</strong> ขออนุญาตใช้รถยนต์ส่วนกลางของโรงเรียนไปราชการ</p>
      </header>

      <p><strong>เรียน</strong> ผู้อำนวยการโรงเรียนมกุฎเมืองราชวิทยาลัย</p>
      <p className="indent-8">ด้วยข้าพเจ้า <Blank>{booking.userName}</Blank> ตำแหน่ง <Blank>{requesterPosition}</Blank></p>
      <p>กลุ่มสาระการเรียนรู้ / กลุ่มงาน <Blank>{booking.department}</Blank></p>
      <p>มีความประสงค์ขอใช้รถยนต์ส่วนกลางของโรงเรียน เพื่อ{' '}
        {purposes.map((label, index) => (
          <span key={label} className="mr-2 inline-block">{purposeIndex === index ? '☑' : '☐'} {label}</span>
        ))}
        <span className="inline-block">{purposeIndex < 0 && purpose ? '☑' : '☐'} อื่น ๆ (โปรดระบุ)</span>
        {' '}<Blank>{purpose}</Blank>
      </p>
      <p>ณ (โปรดระบุสถานที่) <Blank>{booking.destination}</Blank></p>
      <p>จำนวนผู้โดยสาร ครู <Blank>{teachers.length || (knownPassengerCounts ? '0' : undefined)}</Blank> คน
        {' '}นักเรียน <Blank>{students.length || (knownPassengerCounts ? '0' : undefined)}</Blank> คน
        {' '}รวม <strong>{booking.passengerCount}</strong> คน
        {passengers.length > 0 && <> ดังนี้ <span className="vehicle-memo-passengers">{passengers.join(', ')}</span></>}
      </p>
      <p>ในวันที่ <Blank>{startDay}</Blank> เดือน <Blank>{startMonth}</Blank> พ.ศ. <Blank>{startYear}</Blank>
        {' '}เวลาออกเดินทาง <Blank>{booking.startTime}</Blank> น.</p>
      <p>ถึงวันที่ <Blank>{endDay}</Blank> เดือน <Blank>{endMonth}</Blank> พ.ศ. <Blank>{endYear}</Blank>
        {' '}เวลาเดินทางกลับ <Blank>{booking.endTime}</Blank> น.</p>
      <p>โดยใช้น้ำมันเชื้อเพลิงจาก ☐ ส่วนกลาง　☐ ส่วนตัว　☐ อื่น ๆ (โปรดระบุ) <Blank /></p>

      <section aria-label="ข้อมูลรถและพนักงานขับรถ" className="break-inside-avoid">
        <p><strong>รถที่จัดสรร</strong> <Blank>{vehicleName}</Blank> ทะเบียนรถ <Blank>{plate}</Blank></p>
        <p><strong>พนักงานขับรถ</strong> <Blank>{driverName}</Blank>
          {driverPhone && <> โทรศัพท์ <Blank>{driverPhone}</Blank></>}</p>
        {booking.isExternalRental && booking.rentalDetails?.trim() && (
          <p>รายละเอียดรถเช่า <Blank>{booking.rentalDetails}</Blank></p>
        )}
      </section>

      <p className="indent-8">จึงเรียนมาเพื่อโปรดพิจารณา</p>
      <div className="vehicle-memo-signatures">
        <div>
          <p>ลงชื่อ <Blank width="28ch" /> ผู้ขอใช้รถ</p>
          <p>( {booking.userName} )</p>
          <p>วันที่ <Blank width="5ch" /> / <Blank width="5ch" /> / <Blank width="5ch" /></p>
        </div>
        <div>
          <p>ลงชื่อ <Blank width="28ch" /></p>
          <p>( {reviewerName || <Blank width="25ch" />} )</p>
          <p>หัวหน้างานยานพาหนะและบริการสาธารณะ</p>
        </div>
      </div>
    </article>
    </div>
  );
}
