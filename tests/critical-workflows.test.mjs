import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('audit trail is database-backed, access-controlled, and contains no seeded evidence', () => {
  const bootstrap = read('public/api/bootstrap.php');
  const endpoint = read('public/api/audit-logs.php');
  const consoleModule = read('src/components/modules/AdminConsoleModule.tsx');
  const apiClient = read('src/lib/api.ts');

  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS audit_logs/);
  assert.match(bootstrap, /register_shutdown_function/);
  assert.match(bootstrap, /http_response_code\(\) >= 400/);
  assert.doesNotMatch(bootstrap, /INSERT INTO audit_logs[^;]*(password|citizen)/s);
  assert.match(endpoint, /require_roles\('admin', 'director'\)/);
  assert.match(endpoint, /FROM audit_logs ORDER BY created_at DESC/);
  assert.match(apiClient, /listAuditLogs/);
  assert.match(consoleModule, /adminApi\.listAuditLogs\(\)/);
  assert.doesNotMatch(consoleModule, /id: 'log-[123]'/);
  assert.doesNotMatch(consoleModule, /Toyota Commuter \(ขค 1456\)/);
});

test('workflow authorization reads assignments from MySQL before the bundled fallback', () => {
  const source = read('public/api/db.php');
  const databaseLookup = source.indexOf("SELECT pipeline_json FROM approval_pipelines");
  const fallbackLookup = source.indexOf("pipelines_config.json");
  assert.ok(databaseLookup >= 0, 'approval_pipelines lookup is required');
  assert.ok(fallbackLookup > databaseLookup, 'JSON must only be a fallback after MySQL');
});

test('every core workflow persists web notifications and attempts linked LINE delivery', () => {
  for (const endpoint of ['leaves.php', 'official-duties.php', 'vehicles.php', 'rooms.php', 'repairs.php', 'substitutes.php']) {
    const source = read(`public/api/${endpoint}`);
    assert.match(source, /INSERT INTO notifications/, `${endpoint} must persist a web notification`);
    assert.match(source, /line_notify_linked_users/, `${endpoint} must notify only linked recipient accounts`);
  }
});

test('authoritative admin settings are persisted by APIs, not browser storage', () => {
  const context = read('src/context/AppContext.tsx');
  const consoleModule = read('src/components/modules/AdminConsoleModule.tsx');
  assert.doesNotMatch(context, /getItem\('mmv_admin_(vehicles|rooms|pipelines)/);
  assert.doesNotMatch(consoleModule, /localStorage/);
  assert.match(read('public/api/vehicles.php'), /ON DUPLICATE KEY UPDATE/);
  assert.match(read('public/api/settings.php'), /system_settings/);
});

test('password policy is consistently six characters in frontend and API', () => {
  assert.match(read('src/components/LoginScreen.tsx'), /minLength=\{6\}/);
  assert.match(read('public/api/auth.php'), /strlen\(\$newPassword\) < 6/);
});

test('driver LINE acknowledgement notifies both requester and allocator', () => {
  const source = read('public/api/vehicles.php');
  assert.match(source, /\$booking\['user_id'\], workflow_assignee\('pipe-vehicle', 3, 'MMV04'\)/);
  assert.match(source, /driver_ack_token_hash/);
  assert.match(source, /driver\.name AS assigned_driver_name, driver\.phone AS assigned_driver_phone/);
  assert.match(source, /'พนักงานขับรถ' => \$booking\['assigned_driver_name'\]/);
  assert.match(source, /'พนักงานขับรถ' => \$currentUser\['name'\]/);
  assert.match(source, /'เบอร์โทรคนขับ' => \$currentUser\['phone'\]/);
  assert.match(source, /'จัดสรรรถให้คำขอแล้ว'[\s\S]*?'พนักงานขับรถ'/);
  assert.match(source, /function render_driver_ack_page/);
  assert.match(source, /Content-Type: text\/html; charset=UTF-8/);
  assert.match(source, /ลิงก์หมดอายุหรือรับทราบแล้ว/);
  assert.doesNotMatch(source, /echo '<meta charset="utf-8"><h2>/);
});

test('leave and official-duty records are private to the owner unless reviewer or executive', () => {
  const leaveSource = read('public/api/leaves.php');
  const dutySource = read('public/api/official-duties.php');

  assert.match(leaveSource, /can_view_all_leave_records\(\$currentUser, \$leaveApprovers\)/);
  assert.match(dutySource, /can_view_all_duty_records\(\$currentUser, \$dutyApprovers\)/);
  assert.match(leaveSource, /WHERE user_id = \? AND deleted_at IS NULL ORDER BY created_at DESC/);
  assert.match(dutySource, /\$row\['user_id'\][\s\S]*?\$currentUserId/);
  assert.match(dutySource, /in_array\(\$currentUserName,[\s\S]*?\$participants/);
  assert.doesNotMatch(leaveSource, /WHERE user_id = \? OR user_name = \?/);
  assert.doesNotMatch(dutySource, /DUTY_ACADEMIC_MANAGER_IDS/);
});

test('repair records and transitions are bound to immutable user IDs and current workflow state', () => {
  const source = read('public/api/repairs.php');

  assert.match(source, /WHERE assigned_technician_id=\? OR assigned_technician_ids LIKE \? OR user_id=\?/);
  assert.doesNotMatch(source, /assigned_technician=\? OR user_id=\? OR user_name=\?/);
  assert.match(source, /repair_stage='reported' AND status='pending'/);
  assert.match(source, /in_array\(\(string\)\$currentUser\['id'\],\$assignedIds,true\)/);
  assert.match(source, /repair_stage='head_acknowledged' AND status='in_progress'/);
  assert.match(source, /repair_stage='repaired_pending_confirm' AND status='in_progress' AND user_id=\?/);
  assert.match(source, /if \(\(string\)\$currentUser\['id'\]!==\$ticket\['user_id'\]\) api_error\('เฉพาะผู้แจ้งเท่านั้นที่ยืนยันงานได้'/);
});

test('opening a related record clears its unread bell notification', () => {
  const endpoint = read('public/api/notifications.php');
  const context = read('src/context/AppContext.tsx');
  const moduleFiles = {
    leave: 'LeaveModule.tsx',
    official_duty: 'OfficialDutyModule.tsx',
    vehicle: 'VehicleModule.tsx',
    room: 'RoomBookingModule.tsx',
    repair: 'RepairModule.tsx',
    substitute: 'SubstituteModule.tsx',
    portfolio: 'PortfolioModule.tsx',
    lesson_plan: 'LessonPlanModule.tsx',
  };

  assert.match(endpoint, /SELECT id, title, message, module, related_id, read_at, created_at/);
  assert.match(endpoint, /if \(\$action === 'mark_related_read'\)/);
  assert.match(endpoint, /WHERE user_id = \? AND module = \? AND related_id = \?/);
  assert.match(context, /markRelatedNotificationsAsRead/);
  assert.match(context, /notificationsApi\.markRelatedRead\(module, relatedId\)/);
  for (const [module, file] of Object.entries(moduleFiles)) {
    assert.match(read(`src/components/modules/${file}`), new RegExp(`markRelatedNotificationsAsRead\\('${module}'`));
  }
});

test('substitute teachers can accept or reject and schedulers can choose a replacement', () => {
  const endpoint = read('public/api/substitutes.php');
  const module = read('src/components/modules/SubstituteModule.tsx');
  const apiClient = read('src/lib/api.ts');
  const migration = read('database/migrations/007_substitute_response.sql');

  assert.doesNotMatch(endpoint, /UPDATE substitute_teachings SET stage='acknowledged'.*WHERE id=\?/s);
  assert.match(endpoint, /if \(\$action === 'acknowledge'\)/);
  assert.match(endpoint, /if \(\$action === 'reject'\)/);
  assert.match(endpoint, /if \(\$action === 'reassign'\)/);
  assert.match(endpoint, /stage = 'rejected', status = 'rejected'/);
  assert.match(endpoint, /stage = 'pending_ack', status = 'pending'/);
  assert.match(endpoint, /ครูผู้รับสอนแทนปฏิเสธ กรุณาเลือกครูท่านอื่น/);
  assert.match(endpoint, /ครูผู้สอนแทนรับทราบแล้ว/);
  assert.match(module, /รับทราบ — สะดวกสอน/);
  assert.match(module, /ปฏิเสธ — ไม่สะดวก/);
  assert.match(module, /เปลี่ยนครูสอนแทน/);
  assert.match(endpoint, /in_array\(\$stage, \['rejected', 'acknowledged'\], true\)/);
  assert.match(endpoint, /reassignment_history = \?, request_version = request_version \+ 1/);
  assert.match(apiClient, /action: 'reassign'/);
  assert.match(migration, /rejection_reason/);
});

test('repair reports notify only the single reviewer configured in Admin Console', () => {
  const source = read('public/api/repairs.php');

  assert.match(source, /function repair_manager\(PDO \$db, string \$configuredUserId\)/);
  assert.match(source, /SELECT id FROM users WHERE id=\? AND status='active' LIMIT 1/);
  assert.doesNotMatch(source, /array_unique\(\[\$preferred, 'MMV96', 'MMV97'\]\)/);
  assert.doesNotMatch(source, /role IN \('admin','director'\) ORDER BY id LIMIT 1/);
  assert.match(source, /repair_notify\(\$database,\$managerId,'มีรายการแจ้งซ่อมใหม่รอตรวจสอบ'/);
});

test('repair assignees are visible, validated, and use the current safe defaults', () => {
  const endpoint = read('public/api/repairs.php');
  const pipelinesEndpoint = read('public/api/pipelines.php');
  const defaults = read('public/api/pipelines_config.json');
  const adminConsole = read('src/components/modules/AdminConsoleModule.tsx');
  const repairModule = read('src/components/modules/RepairModule.tsx');

  assert.match(endpoint, /repair_assignment\(\$database, 'audiovisual_handler', 'MMV18'\)/);
  assert.match(defaults, /"assignedUserId": "MMV18"/);
  assert.match(repairModule, /isAudioVisual \? 'MMV18' : 'MMV03'/);
  assert.match(adminConsole, /ตั้งค่าผู้รับผิดชอบระบบแจ้งซ่อม/);
  assert.match(adminConsole, /ผู้ดำเนินการซ่อมอาคารสถานที่/);
  assert.doesNotMatch(adminConsole, /pipeline\.id === 'pipe-repair-build'\) && step\.stepNumber === 3/);
  assert.match(pipelinesEndpoint, /repair_role_required/);
  assert.match(pipelinesEndpoint, /repair_role_unavailable/);
  assert.match(pipelinesEndpoint, /SELECT id FROM users WHERE id = \? AND status = 'active' LIMIT 1/);
});

test('repair assignments can be edited from Admin Console or phpMyAdmin using one SQL source', () => {
  const databaseApi = read('public/api/db.php');
  const pipelinesEndpoint = read('public/api/pipelines.php');
  const endpoint = read('public/api/repairs.php');
  const migration = read('database/migrations/006_repair_assignments.sql');
  const adminConsole = read('src/components/modules/AdminConsoleModule.tsx');

  assert.match(databaseApi, /CREATE TABLE IF NOT EXISTS repair_assignments/);
  assert.match(databaseApi, /function repair_assignment\(PDO \$database, string \$roleKey/);
  assert.match(pipelinesEndpoint, /UPDATE repair_assignments SET user_id = \?, updated_by = \? WHERE role_key = \?/);
  assert.match(pipelinesEndpoint, /SELECT pipeline_id, step_number, user_id FROM repair_assignments/);
  assert.match(endpoint, /repair_assignment\(\$database, 'building_reviewer', 'MMV03'\)/);
  assert.match(endpoint, /repair_assignment\(\$database, 'building_technician', 'MMV20'\)/);
  assert.match(migration, /'audiovisual_handler'.*'MMV18'/s);
  assert.match(adminConsole, /phpMyAdmin ได้ที่ตาราง repair_assignments/);
});

test('audiovisual and IT repair reviewer starts work directly without assigning another technician', () => {
  const endpoint = read('public/api/repairs.php');
  const module = read('src/components/modules/RepairModule.tsx');

  assert.match(endpoint, /\$requestedIds=\$isAvTicket \? \[\$managerId\]/);
  assert.match(endpoint, /repair_manager\(\$database, \$isAvTicket\?\$avManager:\$buildingManager\)/);
  assert.match(module, /!getCategoryInfo\(selectedTicket\.category\)\.isAV/);
  assert.match(module, /รับแจ้ง & เริ่มดำเนินการ/);
});

test('new repair form exposes only work streams without revealing assignee names', () => {
  const endpoint = read('public/api/repairs.php');
  const module = read('src/components/modules/RepairModule.tsx');

  assert.match(module, /<option value="audio_visual">🖥️ งานโสตฯ<\/option>/);
  assert.match(module, /<option value="building">🏛️ งานอาคารสถานที่<\/option>/);
  assert.doesNotMatch(module, /<option value="computer_network">/);
  assert.doesNotMatch(module, /<option value="electricity">/);
  assert.match(endpoint, /in_array\(\$category, \['audio_visual', 'building'\], true\)/);
  assert.match(module, /ระบบจะส่งการแจ้งเตือนไปยังผู้รับผิดชอบโดยอัตโนมัติ/);
  assert.doesNotMatch(module, /<option value="audio_visual">[^<]*getAssignedManagerName/);
});

test('official-duty requests enter secretary review and returned requests can be resubmitted', () => {
  const source = read('public/api/official-duties.php');
  const edits = read('public/api/pending-request-edit.php');
  const notifications = read('public/api/pending-request-notifications.php');

  assert.match(source, /function duty_active_assignee\(PDO \$database, string \$configuredUserId, string \$stepLabel\)/);
  assert.match(source, /\$secretaryRecipientId = duty_active_assignee\(/);
  assert.match(source, /'secretary_ack' => workflow_assignee\('pipe-duty', 2, 'MMV14'\)/);
  assert.match(source, /'acknowledge_secretary'/);
  assert.match(source, /\$returnStage = \$expectedStage === 'secretary_ack'/);
  assert.match(edits, /function pending_request_secretary_return\(/);
  assert.match(edits, /status='pending',current_stage='secretary_ack',secretary_ack=NULL,first_action_at=NULL/);
  assert.match(notifications, /workflow_assignee\('pipe-duty',2,'MMV14'\)/);
});

test('new Thai and foreign personnel accounts accept unique alphanumeric logins', () => {
  const usersApi = read('public/api/users.php');
  const adminConsole = read('src/components/modules/AdminConsoleModule.tsx');
  assert.match(usersApi, /!\$userExists && !preg_match\('\/\^\[A-Za-z0-9\]\{6,20\}\$\//);
  assert.match(usersApi, /duplicate_citizen_id/);
  assert.match(usersApi, /'loginCitizenId'/);
  assert.match(usersApi, /'temporaryPassword'/);
  assert.match(adminConsole, /บันทึกบัญชีใหม่ลงฐานข้อมูลแล้ว/);
  assert.match(adminConsole, /required=\{isCreatingUser\}/);
});

test('deleted personnel stay hidden after Admin Console refresh', () => {
  const usersApi = read('public/api/users.php');
  const adminConsole = read('src/components/modules/AdminConsoleModule.tsx');

  assert.match(usersApi, /\$statusFilter = " WHERE status = 'active'"/);
  assert.match(usersApi, /UPDATE users SET status = 'inactive' WHERE id = \? AND status = 'active'/);
  assert.match(usersApi, /\$statement->rowCount\(\) !== 1/);
  assert.match(adminConsole, /setUsersList\(await adminApi\.listUsers\(\)\)/);
});

test('only foreign-teacher leave notifications are bilingual', () => {
  const notifier = read('public/api/line-notifier.php');
  const leaveApi = read('public/api/leaves.php');
  const thaiOnlyApis = ['diagnostics.php', 'notifications.php', 'official-duties.php', 'repairs.php', 'rooms.php', 'substitutes.php', 'vehicles.php'];

  assert.match(notifier, /function mmv_bilingual_notification_title/);
  assert.match(notifier, /function mmv_bilingual_notification_fields/);
  assert.match(notifier, /EN: /);
  assert.match(notifier, /Review Leave/);
  assert.match(leaveApi, /\$bilingual \? mmv_bilingual_notification_title\(\$title\) : \$title/);
  assert.match(leaveApi, /\$isForeignLeave = is_foreign_leave_request\(\$database, \$created\)/);
  assert.match(leaveApi, /\], \$id, \$isForeignLeave\)/);
  for (const filename of thaiOnlyApis) {
    assert.doesNotMatch(read(`public\/api\/${filename}`), /mmv_bilingual_notification_(title|fields|message)/);
  }
});

test('English Program leave requests use the dedicated English Program approval route', () => {
  const leaveApi = read('public/api/leaves.php');
  const workflow = read('src/config/approvalWorkflow.ts');
  const adminConsole = read('src/components/modules/AdminConsoleModule.tsx');
  const pipelinesApi = read('public/api/pipelines.php');
  const form = read('src/components/ForeignLeavePrintDocument.tsx');
  const globalStyles = read('src/app/globals.css');

  assert.match(leaveApi, /workflow_assignee\('pipe-leave-foreign', 1, 'MMV11'\)/);
  assert.match(leaveApi, /personnel_type = 'ครูต่างชาติ'/);
  assert.match(leaveApi, /is_ep_leave_department\(\$leave\) && is_foreign_leave_request\(\$database, \$leave\)/);
  assert.match(leaveApi, /\$expectedStage === 'admin_review' && is_ep_leave_request\(\$database, \$leave\)/);
  assert.match(workflow, /request\?\.usesEpLeaveReviewer/);
  assert.match(leaveApi, /leave_approver_for\(\$database, \$leaveApprovers, \$foreignLeaveReviewerId, \$expectedStage, \$leave\)/);
  assert.match(workflow, /FOREIGN_LEAVE_REVIEWER_ID = 'MMV11'/);
  assert.match(workflow, /getPipelineAssignee\(pipelines, 'pipe-leave-foreign', 1, FOREIGN_LEAVE_REVIEWER_ID\)/);
  assert.match(adminConsole, /id: 'pipe-leave-foreign'/);
  assert.match(adminConsole, /การตั้งค่าย่อย: ใบลากลุ่มงาน English Program/);
  assert.match(pipelinesApi, /INSERT IGNORE INTO approval_pipelines/);
  assert.match(form, /Miss Parichart Boonmee/);
  assert.match(form, /Miss Suriyapohn Noppakornsettakul/);
  assert.match(form, /Miss Monthatip Saowakon/);
  assert.match(form, /Cumulative Leave Record/);
  assert.match(form, /font-family:'TH SarabunPSK','Sarabun',sans-serif;font-size:14pt/);
  assert.match(form, /await document\.fonts\.ready/);
  assert.match(globalStyles, /url\('\/fonts\/th-sarabun-psk-regular\.ttf'\)/);
  assert.match(globalStyles, /url\('\/fonts\/th-sarabun-psk-bold\.ttf'\)/);
  assert.ok(readFileSync(new URL('../public/fonts/th-sarabun-psk-regular.ttf', import.meta.url)).length > 0);
  assert.ok(readFileSync(new URL('../public/fonts/th-sarabun-psk-bold.ttf', import.meta.url)).length > 0);
  assert.match(form, /\.foreign-leave-paper h1\{margin:0 0 4mm;text-align:center;font-size:16pt;font-weight:700\}/);
  assert.match(form, /request\.leaveSummary\?\.\[key\]/);
  assert.match(form, /Previous/);
  assert.match(form, /Current/);
  assert.match(form, /Total/);
  assert.match(form, /foreign-stats-section/);
  assert.match(form, /\.foreign-stats-section\{display:inline-block;width:92mm;min-width:92mm;max-width:92mm;margin:1\.5mm auto 2mm 0\}/);
  assert.match(form, /\.foreign-stats-table\{display:table!important;width:92mm!important;min-width:92mm!important;max-width:92mm!important\}/);
  assert.match(form, /style=\{\{ width: '92mm', maxWidth: '92mm', marginLeft: 0, marginRight: 'auto' \}\}/);
  assert.match(form, /className="foreign-stats-table" style=\{\{ display: 'table', width: '92mm', minWidth: '92mm', maxWidth: '92mm' \}\}/);
  assert.match(form, /<col style=\{\{ width: '26mm' \}\} \/>/);
  assert.match(form, /Array\.from\(\{ length: 6 \}/);
  assert.match(form, /const \[previewScale, setPreviewScale\] = React\.useState\(1\)/);
  assert.match(form, /className="foreign-leave-stage"/);
  assert.match(form, /transform:none!important/);
  assert.doesNotMatch(form, /foreign-stats-signature-grid/);
  assert.match(read('src/components/modules/LeaveModule.tsx'), /setSelectedRequest\(null\);\s*setPrintRequest\(requestToPrint\)/);
  assert.match(read('src/components/modules/LeaveModule.tsx'), /grid grid-cols-1 sm:grid-cols-2 gap-3/);
  assert.match(read('src/components/modules/LeaveModule.tsx'), /max-h-\[96dvh\] sm:max-h-\[92vh\]/);
});

test('school news and orders persist in MySQL and are reloaded after refresh', () => {
  const endpoint = read('public/api/content.php');
  const context = read('src/context/AppContext.tsx');

  assert.match(endpoint, /CREATE TABLE IF NOT EXISTS school_news/);
  assert.match(endpoint, /CREATE TABLE IF NOT EXISTS school_orders/);
  assert.match(endpoint, /INSERT INTO school_news/);
  assert.match(endpoint, /INSERT INTO school_orders/);
  assert.match(endpoint, /require_content_publisher\(\$currentUser\)/);
  assert.match(context, /contentApi\.list\(\)/);
  assert.match(context, /contentApi\.createNews\(news, image\)/);
  assert.match(context, /contentApi\.createOrder\(order, document\)/);
});

test('school orders accept validated documents and use the six official work groups', () => {
  const endpoint = read('public/api/content.php');
  const dashboard = read('src/components/Dashboard.tsx');

  assert.match(endpoint, /\$_FILES\['document'\]/);
  assert.match(endpoint, /move_uploaded_file/);
  assert.match(endpoint, /15 \* 1024 \* 1024/);
  assert.match(endpoint, /'academic_administration'/);
  assert.match(endpoint, /'english_program'/);
  assert.match(dashboard, /กลุ่มบริหารวิชาการ/);
  assert.match(dashboard, /กลุ่มบริหารบุคคล/);
  assert.match(dashboard, /กลุ่มบริหารงบประมาณ/);
  assert.match(dashboard, /กลุ่มบริหารทั่วไป/);
  assert.match(dashboard, /กลุ่มงานอำนวยการ/);
  assert.match(dashboard, /กลุ่มงาน English Program/);
});

test('staff portfolios use six categories, personal folders, shared viewing, and attachments', () => {
  const endpoint = read('public/api/portfolios.php');
  const module = read('src/components/modules/PortfolioModule.tsx');
  const context = read('src/context/AppContext.tsx');
  const types = read('src/types/index.ts');

  assert.match(types, /'award' \| 'training' \| 'work' \| 'certificate' \| 'school' \| 'administration'/);
  assert.match(endpoint, /CREATE TABLE IF NOT EXISTS staff_portfolios/);
  assert.match(endpoint, /SELECT \* FROM staff_portfolios ORDER BY date_received DESC/);
  assert.doesNotMatch(endpoint, /SELECT \* FROM staff_portfolios WHERE user_id/);
  assert.match(endpoint, /uploads\/portfolios\/.*\$safeUserId/);
  assert.match(endpoint, /\(string\) \$currentUser\['id'\]/);
  assert.match(endpoint, /\$_FILES\['attachments'\]/);
  assert.match(endpoint, /count\(\$files\) > 10/);
  assert.match(context, /portfoliosApi\.list\(\)/);
  assert.match(context, /portfoliosApi\.create\(item, attachments\)/);
  assert.match(module, /บุคลากรทุกคนในกลุ่ม/);
  assert.match(module, /เลือกกลุ่มสาระหรือกลุ่มงาน/);
  assert.match(module, /เลือกบุคลากรที่ต้องการตรวจสอบ/);
  assert.match(module, /ทุกกลุ่มสาระ\/กลุ่มงาน/);
  assert.match(module, /item\.department === filterDepartment/);
  assert.match(module, /ส่งออก Excel/);
  assert.match(module, /label: 'รางวัล\/ผลงาน'/);
  assert.match(module, /label: 'วิทยากร\/ครูผู้ฝึกซ้อม'/);
  assert.match(module, /label: 'เกียรติบัตร\/อื่นๆ'/);
  assert.match(module, /label: 'ผลงานโรงเรียน'/);
  assert.match(module, /label: 'ผลงานฝ่ายบริหาร'/);
  assert.match(endpoint, /'school', 'administration'/);
  assert.match(module, /application\/vnd\.ms-excel/);
  assert.match(module, /\.xls`\.replace/);
  assert.match(module, /filteredPortfolios\.map/);
  assert.match(module, /ภาคเรียน\/ปีการศึกษา/);
  assert.match(module, /เลือกปีการศึกษา/);
  assert.match(module, /เลือกภาคเรียน/);
  assert.match(module, /กลับสู่ \{currentSemester\}\/\{currentAcademicYear\}/);
  assert.match(module, /item\.academicYear === filterAcademicYear/);
  assert.match(module, /item\.semester === filterSemester/);
  assert.match(module, /type="file" multiple/);
});

test('academic period rollover keeps historical records and resets every current-period view', () => {
  const bootstrap = read('public/api/bootstrap.php');
  const settings = read('public/api/settings.php');
  const context = read('src/context/AppContext.tsx');
  const filter = read('src/components/AcademicPeriodFilter.tsx');

  assert.match(bootstrap, /function current_academic_period/);
  assert.match(bootstrap, /setting_key = 'school'/);
  assert.match(settings, /preg_match\('\/\^\\d\{4\}\$\/'/);
  assert.match(settings, /in_array\(\$semester, \['1', '2'\]/);
  for (const endpoint of ['leaves.php', 'official-duties.php', 'vehicles.php', 'rooms.php', 'repairs.php', 'substitutes.php', 'portfolios.php', 'lesson-plans.php']) {
    const source = read(`public/api/${endpoint}`);
    assert.match(source, /academic_year/, `${endpoint} must persist an academic year`);
    assert.match(source, /semester/, `${endpoint} must persist a semester`);
    assert.match(source, /current_academic_period/, `${endpoint} must use the administrator's current period`);
  }
  assert.doesNotMatch(context, /inCurrentAcademicPeriod/);
  assert.doesNotMatch(filter, /เปลี่ยนตัวเลือกเพื่อดูข้อมูลย้อนหลัง/);
  for (const module of ['LeaveModule.tsx', 'OfficialDutyModule.tsx', 'VehicleModule.tsx', 'RoomBookingModule.tsx', 'RepairModule.tsx', 'SubstituteModule.tsx', 'LessonPlanModule.tsx']) {
    assert.match(read(`src/components/modules/${module}`), /AcademicPeriodFilterBar/, `${module} must expose historical period selection`);
  }
});

test('users can opt in to a secure 30-day persistent login', () => {
  const bootstrap = read('public/api/bootstrap.php');
  const auth = read('public/api/auth.php');
  const login = read('src/components/LoginScreen.tsx');
  const client = read('src/lib/api.ts');

  assert.match(login, /จดจำการเข้าสู่ระบบ/);
  assert.match(login, /checked=\{rememberLogin\}/);
  assert.match(client, /rememberLogin = false/);
  assert.match(auth, /\$rememberLogin = \(\$input\['rememberLogin'\]/);
  assert.match(auth, /'expires' => time\(\) \+ \(30 \* 24 \* 60 \* 60\)/);
  assert.match(auth, /'httponly' => true/);
  assert.match(auth, /'samesite' => 'Strict'/);
  assert.match(bootstrap, /session\.gc_maxlifetime/);
});

test('document review is permission-scoped and lists the earliest submission first', () => {
  const sidebar = read('src/components/Sidebar.tsx');
  const page = read('src/app/page.tsx');
  const permission = read('src/config/approvalWorkflow.ts');
  const review = read('src/components/modules/DocumentReviewModule.tsx');
  const workflowApi = read('public/api/document_workflows.php');
  const pipelinesApi = read('public/api/pipelines.php');
  const fallbackPipelines = read('public/api/pipelines_config.json');

  assert.match(sidebar, /document_review/);
  assert.match(sidebar, /canReviewDocuments\(pipelinesConfig, currentUser\)/);
  assert.match(page, /case 'document_review'/);
  assert.match(page, /<DocumentReviewModule \/>/);
  assert.match(permission, /pipe-document-review/);
  assert.match(permission, /getDocumentReviewerIds/);
  assert.doesNotMatch(permission, /DOCUMENT_REVIEW_EXECUTIVE_ROLES/);
  assert.match(review, /new Date\(left\.createdAt\)\.getTime\(\) - new Date\(right\.createdAt\)\.getTime\(\)/);
  assert.match(review, /วัน–เวลาที่ส่ง/);
  assert.match(review, /ครูผู้ส่ง/);
  assert.match(review, /submittedAt\(item\.createdAt\)/);
  assert.match(review, /md:hidden/);
  assert.match(review, /hidden overflow-x-auto md:block/);
  assert.match(workflowApi, /workflow_document_reviewer_ids/);
  assert.doesNotMatch(workflowApi, /\['admin', 'director'\]/);
  assert.match(workflowApi, /pipe-document-review/);
  assert.match(pipelinesApi, /pipe-document-review/);
  assert.match(fallbackPipelines, /pipe-document-review/);
});

test('executives can view all operational records without granting blanket admin access', () => {
  const workflow = read('src/config/approvalWorkflow.ts');
  const bootstrap = read('public/api/bootstrap.php');
  const leaves = read('public/api/leaves.php');
  const duties = read('public/api/official-duties.php');
  const documents = read('public/api/document_workflows.php');
  const lessons = read('public/api/lesson-plans.php');
  const repairs = read('public/api/repairs.php');
  const substitutes = read('public/api/substitutes.php');
  const lessonModule = read('src/components/modules/LessonPlanModule.tsx');
  const substituteModule = read('src/components/modules/SubstituteModule.tsx');
  const usersApi = read('public/api/users.php');
  const adminConsole = read('src/components/modules/AdminConsoleModule.tsx');

  assert.match(workflow, /EXECUTIVE_ROLES = \[[\s\S]*'director'[\s\S]*'deputy_personnel'[\s\S]*'deputy_budget'[\s\S]*'deputy_general'/);
  assert.doesNotMatch(workflow, /EXECUTIVE_ROLES = \[[\s\S]{0,100}'admin'/);
  assert.match(bootstrap, /function is_executive_role/);
  assert.match(bootstrap, /\['director', 'deputy_personnel', 'deputy_budget', 'deputy_general'\]/);
  [leaves, duties, documents, lessons, repairs, substitutes].forEach(source => assert.match(source, /is_executive_role/));
  assert.match(workflow, /isExecutiveUser[\s\S]*position[\s\S]*includes\('ผู้อำนวยการ'\)/);
  assert.match(bootstrap, /str_contains\(\$position, 'ผู้อำนวยการ'\)/);
  assert.match(lessonModule, /canViewAllPlans = isAcademicStaff \|\| isExecutiveUser/);
  assert.match(substituteModule, /canViewAllSubstitute[\s\S]*isExecutiveUser/);
  assert.doesNotMatch(substitutes, /\$role === 'admin'/);
  assert.doesNotMatch(lessons, /\['admin','director','head','academic_affairs'\]/);
  assert.match(usersApi, /'deputy_general'/);
  assert.match(adminConsole, /value="deputy_general"/);
});

test('document text annotations can be freely positioned, resized, and right aligned', () => {
  const viewer = read('src/components/DocumentSigningViewer.tsx');
  const endpoint = read('public/api/document_workflows.php');
  const types = read('src/types/index.ts');

  assert.match(viewer, /ความกว้างกล่องข้อความ/);
  assert.match(viewer, /ชิดขวา/);
  assert.match(viewer, /defaultTextAlign/);
  assert.match(viewer, /Math\.min\(1 - current\.width/);
  assert.match(endpoint, /\['left', 'center', 'right'\]/);
  assert.match(types, /textAlign\?: 'left' \| 'center' \| 'right'/);
});

test('document signing supports multiple signatures and text annotations across pages', () => {
  const viewer = read('src/components/DocumentSigningViewer.tsx');
  const endpoint = read('public/api/document_workflows.php');
  const api = read('src/lib/api.ts');
  const types = read('src/types/index.ts');

  assert.match(viewer, /draftSignatures/);
  assert.match(viewer, /textAnnotations/);
  assert.match(viewer, /วางลายเซ็นแล้ว \{draftSignatures\.length\} ตำแหน่ง/);
  assert.match(viewer, /เพิ่มข้อความแล้ว \{textAnnotations\.length\} รายการ/);
  assert.match(endpoint, /\$signers\[\$index\]\['placements'\]/);
  assert.match(endpoint, /\$signers\[\$index\]\['textAnnotations'\]/);
  assert.match(endpoint, /\$maxSignaturePlacements = 200;/);
  assert.match(endpoint, /count\(\$placementInputs\) > \$maxSignaturePlacements/);
  assert.match(endpoint, /เพิ่มข้อความได้ไม่เกิน 100 รายการ/);
  assert.match(api, /placements, textAnnotations/);
  assert.match(types, /placements\?: Array/);
  assert.match(types, /textAnnotations\?: Array/);
});

test('document workflow can be filtered and reviewed by document type', () => {
  const module = read('src/components/modules/DocumentWorkflowModule.tsx');
  const review = read('src/components/modules/DocumentReviewModule.tsx');
  const endpoint = read('public/api/document_workflows.php');

  assert.match(module, /DocumentTopicFilter/);
  assert.match(module, /aria-label="เลือกชนิดเอกสาร"/);
  assert.match(module, /topicCounts/);
  assert.match(module, /item\.topic === topicFilter/);
  assert.match(module, /ทุกชนิด/);
  assert.doesNotMatch(module, /role="tablist" aria-label="ชนิดเอกสาร"/);
  for (const topic of ['lesson_plan_before', 'learner_quality', 'course_plan', 'classroom_research', 'plc_setup', 'innovation_report']) {
    assert.match(module, new RegExp(topic));
    assert.match(review, new RegExp(topic));
    assert.match(endpoint, new RegExp(topic));
  }
});

test('document handwriting accepts PDF-sized PNG canvases and reports clear limits', () => {
  const viewer = read('src/components/DocumentSigningViewer.tsx');
  const endpoint = read('public/api/document_workflows.php');

  assert.match(endpoint, /function workflow_validate_comment_image/);
  assert.match(endpoint, /2 \* 1024 \* 1024/);
  assert.match(endpoint, /\$width < 100 \|\| \$height < 100 \|\| \$width > 4096 \|\| \$height > 4096/);
  assert.doesNotMatch(endpoint, /\$commentDimensions\[0\] !== 600/);
  assert.match(viewer, /ระบบจะปรับเป็น 600 × 200 พิกเซลให้อัตโนมัติ/);
  assert.match(viewer, /รองรับด้านละ 100–4,096 พิกเซล และไม่เกิน 2 MB/);
});

test('substitute teaching provides a term summary and printable PDF report', () => {
  const module = read('src/components/modules/SubstituteModule.tsx');
  const report = read('src/components/SubstituteSummaryPrintDocument.tsx');

  assert.match(module, /SubstituteSummaryPrintDocument/);
  assert.match(module, /รายงานรายบุคคล PDF/);
  assert.match(module, /\{canViewAllSubstitute && \(\s*<div[\s\S]*?รายงานรายบุคคล PDF/);
  assert.match(module, /showSummaryReport && canViewAllSubstitute/);
  assert.doesNotMatch(module, /SubstitutePrintDocument/);
  assert.doesNotMatch(module, /พิมพ์เอกสารอนุมัติ/);
  assert.doesNotMatch(module, /<span>พิมพ์เอกสาร<\/span>/);
  assert.match(module, /lessons=\{accessibleLessons\}/);
  assert.match(module, /academicYear=\{periodFilter\.academicYear\}/);
  assert.match(report, /รายงานสรุปการสอนแทนรายบุคคล/);
  assert.match(report, /เลือกครูผู้รับสอนแทน/);
  assert.match(report, /lesson\.substituteTeacherId === selectedTeacherId/);
  assert.match(report, /ครูผู้รับสอนแทน/);
  assert.match(report, /ครูเจ้าของคาบ/);
  assert.match(report, /สรุปของครูผู้รับสอนแทนรายบุคคล/);
  assert.match(report, /จำนวน \{reportLessons\.length\} คาบ/);
  assert.doesNotMatch(report, /รับสอนแทนครู<\/th>/);
  assert.doesNotMatch(report, /วันที่รับสอนแทน<\/th>/);
  assert.match(report, /@page \{ size: A4 portrait/);
  assert.doesNotMatch(report, /grid grid-cols-5/);
  assert.match(report, /\{lesson\.periodLabel \|\| lesson\.period\} \/ \{lesson\.time\}/);
  assert.match(report, /\{lesson\.subjectName\} \(\{lesson\.subjectCode\}\)/);
  assert.match(report, /await document\.fonts\.ready/);
  assert.match(report, /window\.print\(\)/);
});

test('leave statistics are provided as a separate role-scoped module', () => {
  const leaveModule = read('src/components/modules/LeaveModule.tsx');
  const module = read('src/components/modules/LeaveStatisticsModule.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const dashboard = read('src/components/Dashboard.tsx');
  const page = read('src/app/page.tsx');
  const workflow = read('src/config/approvalWorkflow.ts');
  const leaveApi = read('public/api/leaves.php');
  assert.doesNotMatch(leaveModule, /leave-statistics-report/);
  assert.match(sidebar, /id: 'leave_summary', label: 'สรุปการลา'/);
  assert.match(page, /case 'leave_summary'/);
  assert.match(sidebar, /item\.id !== 'leave_summary' \|\| canViewLeaveSummary/);
  assert.match(page, /canViewLeaveSummary\(pipelinesConfig, currentUser\)/);
  assert.match(workflow, /LEAVE_SUMMARY_EXECUTIVE_ROLES/);
  assert.doesNotMatch(workflow, /LEAVE_SUMMARY_EXECUTIVE_ROLES = \[\s*'admin'/);
  assert.doesNotMatch(leaveApi, /\$executiveRoles = \['admin'/);
  assert.match(workflow, /getForeignLeaveReviewer\(pipelines\)/);
  assert.match(module, /สรุปสถิติการลาของบุคลากร/);
  assert.match(module, /reportLeaveRequests\.forEach/);
  assert.match(module, /request\.status === 'approved'/);
  assert.match(module, /periodFilter\.academicYear/);
  assert.match(module, /periodFilter\.semester/);
  assert.match(module, /ค้นหาชื่อหรือกลุ่มงาน/);
  assert.match(module, /พิมพ์สรุปการลา/);
  assert.match(module, /leave-statistics-table/);
  assert.match(module, /leave-statistics-table table/);
  assert.doesNotMatch(module, /#leave-statistics-report, #leave-statistics-report \*/);
  assert.match(module, /ตั้งแต่วันที่/);
  assert.match(module, /ถึงวันที่/);
  assert.match(module, /reportStartDate/);
  assert.match(module, /reportEndDate/);
  assert.match(module, /request\.endDate >= reportStartDate/);
  assert.match(module, /request\.startDate <= reportEndDate/);
  assert.match(module, /วันที่เริ่มต้นต้องไม่อยู่หลังวันที่สิ้นสุด/);
  assert.match(module, /เลือกช่วงวันที่รายงาน/);
  assert.doesNotMatch(module, /รายละเอียดรายการลาในช่วงที่เลือก/);
  assert.match(module, /md:hidden/);
  assert.match(module, /hidden overflow-x-auto[\s\S]*md:block/);
  assert.match(module, /รวมอนุมัติ/);
  assert.match(module, /ลาป่วย/);
  assert.match(module, /ลากิจ/);
  assert.match(module, /ลาคลอด/);
  assert.match(module, /ลาอื่น ๆ/);
  assert.match(module, /personalCount/);
  assert.match(module, /sickCount/);
  assert.match(module, /leave-statistics-type-grid[\s\S]*grid-cols-4/);
  assert.match(module, /leave-statistics-type-grid \{[\s\S]*repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(module, /maternityCount/);
  assert.match(module, /otherCount/);
  assert.match(module, /approvedCount/);
  assert.match(module, /รวมทั้งหมด/);
  assert.doesNotMatch(module, />สาย</);
  assert.doesNotMatch(module, />ขาด</);
  assert.match(module, /@page \{ size: A4 portrait/);
  assert.match(module, /document\.fonts\.load\('400 16pt "TH SarabunPSK"', 'ชื่อ สกุล'\)/);
  assert.match(module, /document\.fonts\.load\('700 16pt "TH SarabunPSK"', 'ชื่อ สกุล'\)/);
  assert.match(module, /font-size: 16pt !important/);
  assert.match(module, /font-family: 'TH SarabunPSK'/);
  assert.match(module, /leave-statistics-name-column \{ width: 82mm !important/);
  assert.match(module, /leave-statistics-number-column \{ width: 11mm !important/);
  assert.match(module, /color: #000 !important/);
  assert.match(module, /white-space: nowrap !important/);
  assert.match(module, /leave-statistics-department/);
  assert.match(module, /leave-statistics-department \{[\s\S]*display: none !important/);
  assert.match(module, /display: table-header-group !important/);
  assert.match(module, /page-break-inside: avoid !important/);
});

test('pending work badges remain visible after viewing independently of unread messages', () => {
  const sidebar = read('src/components/Sidebar.tsx');
  const dashboard = read('src/components/Dashboard.tsx');
  const header = read('src/components/Header.tsx');
  const page = read('src/app/page.tsx');
  const context = read('src/context/AppContext.tsx');
  const api = read('public/api/notifications.php');
  assert.match(sidebar, /const unseenCountForModule = \(moduleId: string\) => \{\s*return pendingApprovalsByModule\[moduleId\] \|\| 0/);
  assert.match(sidebar, /unseenCountForModule/);
  assert.match(sidebar, /dashboardNotificationCount/);
  assert.match(sidebar, /school-mis-menu-badges-seen/);
  assert.match(dashboard, /const unseenCountForModule = \(moduleId: string\) => \{\s*return pendingApprovalsByModule\[moduleId\] \|\| 0/);
  assert.match(dashboard, /unseenCountForModule\(srv\.id\)/);
  assert.match(dashboard, /openService\(srv\.id\)/);
  assert.match(sidebar, /openNotificationModal[\s\S]*markMenuBadgeAsSeen\('dashboard'\)/);
  assert.match(sidebar, /openNotificationModal[\s\S]*markAllNotificationsAsRead/);
  assert.match(page, /unreadNotificationCount = notifications\.filter/);
  assert.doesNotMatch(page, /pendingApprovalsCount > 0/);
  assert.match(header, /toggleNotificationMenu[\s\S]*markAllNotificationsAsRead/);
  assert.match(context, /notificationsApi\.markAllRead\(\)/);
  assert.match(api, /mark_all_read[\s\S]*UPDATE notifications SET read_at = COALESCE\(read_at, NOW\(\)\) WHERE user_id = \?/);
});

test('English mode covers navigation and every staff-facing school system', () => {
  const language = read('src/context/LanguageContext.tsx');
  const requiredTranslations = [
    ['สรุปการลา', 'Leave Summary'],
    ['ทำเนียบครูและบุคลากร', 'Teacher and Personnel Directory'],
    ['ระบบขออนุญาตไปราชการ', 'Official Duty Request System'],
    ['ระบบขอใช้รถยนต์ส่วนกลาง', 'School Vehicle Request System'],
    ['ระบบจองห้องประชุมและขอใช้อาคารสถานที่', 'Meeting Room and Facility Booking System'],
    ['รายการแจ้งซ่อม', 'Repair Tickets'],
    ['รายการสอนแทน', 'Substitute Assignments'],
    ['บันทึกผลงานและรางวัลบุคลากร', 'Record Personnel Achievements and Awards'],
    ['คลังแผนการจัดการเรียนรู้', 'Lesson Plan Repository'],
    ['ส่งเอกสารและลงนามออนไลน์', 'Online Document Submission & Signing'],
  ];
  requiredTranslations.forEach(([thai, english]) => {
    assert.ok(language.includes(`'${thai}': '${english}'`), `${thai} must have an English translation`);
  });
  assert.match(language, /translatedAttributes = \['placeholder', 'title', 'aria-label', 'alt'\]/);
  assert.match(language, /translateTree\(document\.body, language\)/);
  assert.match(language, /localStorage\.setItem\(STORAGE_KEY, next\)/);
});

test('leave and official-duty records are private to the owner unless reviewer or executive', () => {
  const leaveSource = read('public/api/leaves.php');
  const dutySource = read('public/api/official-duties.php');

  assert.match(leaveSource, /can_view_all_leave_records\(\$currentUser, \$leaveApprovers\)/);
  assert.match(dutySource, /can_view_all_duty_records\(\$currentUser, \$dutyApprovers\)/);
  assert.match(leaveSource, /WHERE user_id = \? AND deleted_at IS NULL ORDER BY created_at DESC/);
  assert.match(dutySource, /\$row\['user_id'\][\s\S]*?\$currentUserId/);
  assert.match(dutySource, /in_array\(\$currentUserName,[\s\S]*?\$participants/);
  assert.doesNotMatch(leaveSource, /WHERE user_id = \? OR user_name = \?/);
  assert.doesNotMatch(dutySource, /DUTY_ACADEMIC_MANAGER_IDS/);
});

test('repair records and transitions are bound to immutable user IDs and current workflow state', () => {
  const source = read('public/api/repairs.php');

  assert.match(source, /WHERE assigned_technician_id=\? OR assigned_technician_ids LIKE \? OR user_id=\?/);
  assert.doesNotMatch(source, /assigned_technician=\? OR user_id=\? OR user_name=\?/);
  assert.match(source, /repair_stage='reported' AND status='pending'/);
  assert.match(source, /in_array\(\(string\)\$currentUser\['id'\],\$assignedIds,true\)/);
  assert.match(source, /repair_stage='head_acknowledged' AND status='in_progress'/);
  assert.match(source, /repair_stage='repaired_pending_confirm' AND status='in_progress' AND user_id=\?/);
  assert.match(source, /if \(\(string\)\$currentUser\['id'\]!==\$ticket\['user_id'\]\) api_error\('เฉพาะผู้แจ้งเท่านั้นที่ยืนยันงานได้'/);
});
