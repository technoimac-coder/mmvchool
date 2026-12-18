<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/line-notifier.php';
require_once __DIR__ . '/pending-request-edit.php';

$database = require_database();
$currentUser = require_user();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Additive migration for deployments that already have the leave table.
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN attachments longtext NULL"); } catch (Throwable $ignored) { /* column already exists */ }
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN academic_year varchar(10) NULL"); } catch (Throwable $ignored) { /* column already exists */ }
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN semester varchar(1) NULL"); } catch (Throwable $ignored) { /* column already exists */ }
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN secretary_ack json DEFAULT NULL"); } catch (Throwable $ignored) { /* column already exists */ }
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN deleted_at datetime DEFAULT NULL"); } catch (Throwable $ignored) { /* column already exists */ }
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN deleted_by varchar(20) DEFAULT NULL"); } catch (Throwable $ignored) { /* column already exists */ }
$database->exec("UPDATE leave_requests SET academic_year = CASE WHEN MONTH(created_at) < 5 THEN YEAR(created_at) + 542 ELSE YEAR(created_at) + 543 END, semester = CASE WHEN MONTH(created_at) BETWEEN 5 AND 10 THEN '1' ELSE '2' END WHERE academic_year IS NULL OR semester IS NULL");

pending_request_install($database,'leave');
try { $database->exec("ALTER TABLE leave_requests ADD COLUMN cancellation json DEFAULT NULL"); } catch (Throwable $ignored) { /* column already exists */ }

$leaveApprovers = [
    'secretary_ack' => workflow_assignee('pipe-leave', 2, 'MMV14'),
    'admin_review' => workflow_assignee('pipe-leave', 3, 'MMV14'),
    'deputy_approval' => workflow_assignee('pipe-leave', 4, 'MMV04'),
    'director_approval' => workflow_assignee('pipe-leave', 5, 'MMV01'),
];
$foreignLeaveReviewerId = workflow_assignee('pipe-leave-foreign', 1, 'MMV11');

function leave_summary_viewer_ids(): array
{
    foreach (workflow_pipelines() as $pipeline) {
        if (!is_array($pipeline) || (string) ($pipeline['id'] ?? '') !== 'pipe-leave-summary') continue;
        return array_values(array_unique(array_filter(array_map(
            static fn(array $step): string => trim((string) ($step['assignedUserId'] ?? '')),
            is_array($pipeline['steps'] ?? null) ? $pipeline['steps'] : []
        ))));
    }
    return [];
}

function can_view_all_leave_records(array $user, array $approvers): bool
{
    return is_executive_role($user)
        || in_array((string) ($user['id'] ?? ''), array_values($approvers), true)
        || in_array((string) ($user['id'] ?? ''), leave_summary_viewer_ids(), true);
}

function is_foreign_leave_request(PDO $database, array $leave): bool
{
    $statement = $database->prepare("SELECT 1 FROM users WHERE id = ? AND personnel_type = 'ครูต่างชาติ' LIMIT 1");
    $statement->execute([(string) ($leave['user_id'] ?? '')]);
    return (bool) $statement->fetchColumn();
}

function is_ep_leave_department(array $leave): bool
{
    return strtolower(trim((string) ($leave['department'] ?? ''))) === 'กลุ่มงาน english program';
}

function is_ep_leave_request(PDO $database, array $leave): bool
{
    return is_ep_leave_department($leave) && is_foreign_leave_request($database, $leave);
}

function leave_approver_for(PDO $database, array $leaveApprovers, string $foreignLeaveReviewerId, string $expectedStage, array $leave): string
{
    $configuredUserId = $expectedStage === 'admin_review' && is_ep_leave_request($database, $leave)
        ? $foreignLeaveReviewerId
        : (string) ($leaveApprovers[$expectedStage] ?? '');
    if ($configuredUserId === '') return '';

    $statement = $database->prepare("SELECT id FROM users WHERE id = ? AND status = 'active' LIMIT 1");
    $statement->execute([$configuredUserId]);
    $activeUserId = $statement->fetchColumn();
    if (!$activeUserId) api_error('ไม่พบบัญชีผู้ตรวจสอบใบลาที่พร้อมใช้งาน', 503, 'leave_approver_unavailable');
    return (string) $activeUserId;
}

function leave_json(?string $value): ?array
{
    if (!$value) return null;
    $decoded = json_decode($value, true);
    return is_array($decoded) ? $decoded : null;
}

function leave_payload(array $row): array
{
    $payload = [
        'reviewReturns' => array_map(static fn(array $event): array => [
            'reason' => $event['reason'],
            'returnedBy' => $event['returnedBy'],
            'returnedAt' => $event['returnedAt'],
            'previousReviewer' => $event['previousReview']['approvedBy'] ?? '',
        ], leave_json($row['review_returns'] ?? null) ?? []),
        'usesEpLeaveReviewer' => (bool) ($row['_uses_ep_leave_reviewer'] ?? false),
        'configuredReviewer' => $row['_configured_reviewer'] ?? null,
        'id' => (string) $row['id'], 'userId' => (string) $row['user_id'], 'userName' => (string) $row['user_name'],
        'userPosition' => (string) $row['user_position'], 'department' => (string) $row['department'],
        'organization' => (string) $row['organization'], 'writtenAt' => (string) $row['written_at'],
        'leaveType' => (string) $row['leave_type'], 'startDate' => (string) $row['start_date'],
        'endDate' => (string) $row['end_date'], 'totalDays' => (float) $row['total_days'],
        'reason' => (string) $row['reason'], 'contactAddress' => (string) ($row['contact_address'] ?? ''),
        'contactPhone' => (string) ($row['contact_phone'] ?? ''), 'status' => (string) $row['status'],
        'currentStage' => (string) $row['current_stage'], 'createdAt' => substr((string) $row['created_at'], 0, 10),
        'academicYear' => (string) ($row['academic_year'] ?? ''), 'semester' => (string) ($row['semester'] ?? ''),
    ];
    $schedule = leave_json($row['leave_schedule'] ?? null);
    $cancellation = leave_json($row['cancellation'] ?? null);
    if ($cancellation !== null) $payload['cancellation'] = $cancellation;
    if ($schedule !== null) $payload['leaveSchedule'] = $schedule;
    if (!empty($row['attachments'])) {
        $attachments = json_decode((string) $row['attachments'], true);
        if (is_array($attachments)) $payload['attachments'] = $attachments;
    }
    foreach (['other_leave_details' => 'otherLeaveDetails', 'signature_url' => 'signatureUrl'] as $column => $key) {
        if (!empty($row[$column])) $payload[$key] = (string) $row[$column];
    }
    foreach (['leave_stats' => 'leaveStats', 'secretary_ack' => 'secretaryAck', 'admin_review' => 'adminReview', 'deputy_approval' => 'deputyApproval', 'director_approval' => 'directorApproval'] as $column => $key) {
        $value = leave_json($row[$column] ?? null);
        if ($value !== null) $payload[$key] = $value;
    }
    if (isset($row['_leave_summary']) && is_array($row['_leave_summary'])) {
        $payload['leaveSummary'] = $row['_leave_summary'];
    }
    if (isset($row['_last_leave']) && is_array($row['_last_leave'])) {
        $payload['lastLeave'] = $row['_last_leave'];
    }
    return array_merge($payload,pending_request_metadata('leave',$row));
}

function enrich_leave_history(PDO $database, array $rows): array
{
    if (!$rows) return [];

    $userIds = array_values(array_unique(array_map(static fn(array $row): string => (string) $row['user_id'], $rows)));
    $idPlaceholders = implode(',', array_fill(0, count($userIds), '?'));
    $foreignUsers = $database->prepare("SELECT id FROM users WHERE personnel_type = 'ครูต่างชาติ' AND id IN ($idPlaceholders)");
    $foreignUsers->execute($userIds);
    $foreignUserIds = array_fill_keys($foreignUsers->fetchAll(PDO::FETCH_COLUMN), true);
    $normalReviewer = workflow_assignee('pipe-leave', 3, 'MMV14');
    $epReviewer = workflow_assignee('pipe-leave-foreign', 1, 'MMV11');
    $lookupReviewers = $database->prepare("SELECT id, name, position FROM users WHERE id IN (?, ?) AND status = 'active'");
    $lookupReviewers->execute([$normalReviewer, $epReviewer]);
    $reviewers = array_column($lookupReviewers->fetchAll(PDO::FETCH_ASSOC), null, 'id');
    $statement = $database->prepare(
        "SELECT id, user_id, user_name, leave_type, start_date, end_date, total_days, created_at
         FROM leave_requests
         WHERE status = 'approved'
           AND deleted_at IS NULL
           AND user_id IN ($idPlaceholders)
         ORDER BY created_at ASC, id ASC"
    );
    $statement->execute($userIds);
    $approvedRows = $statement->fetchAll();

    foreach ($rows as &$row) {
        $row['_uses_ep_leave_reviewer'] = isset($foreignUserIds[$row['user_id']]) && is_ep_leave_department($row);
        $reviewer = $reviewers[$row['_uses_ep_leave_reviewer'] ? $epReviewer : $normalReviewer] ?? null;
        $row['_configured_reviewer'] = $reviewer ? ['name' => $reviewer['name'], 'position' => $reviewer['position']] : null;
        $summary = [];
        foreach (['sick', 'personal', 'maternity'] as $type) {
            $summary[$type] = ['pastCount' => 0, 'pastDays' => 0];
        }

        $lastLeave = null;
        $rowCreatedAt = (string) $row['created_at'];
        $rowId = (string) $row['id'];
        foreach ($approvedRows as $approved) {
            $sameUser = (string) $approved['user_id'] === (string) $row['user_id'];
            if (!$sameUser) continue;

            $approvedId = (string) $approved['id'];
            $approvedCreatedAt = (string) $approved['created_at'];
            $isEarlier = $approvedCreatedAt < $rowCreatedAt
                || ($approvedCreatedAt === $rowCreatedAt && strcmp($approvedId, $rowId) < 0);
            if (!$isEarlier || $approvedId === $rowId) continue;

            $type = (string) $approved['leave_type'];
            if (isset($summary[$type])) {
                $summary[$type]['pastCount']++;
                $summary[$type]['pastDays'] += (float) $approved['total_days'];
            }
            $lastLeave = [
                'hasHistory' => true,
                'type' => $type,
                'startDate' => (string) $approved['start_date'],
                'endDate' => (string) $approved['end_date'],
                'days' => (float) $approved['total_days'],
            ];
        }

        foreach ($summary as $type => &$totals) {
            $isCurrentType = (string) $row['leave_type'] === $type;
            $totals['currentCount'] = $isCurrentType ? 1 : 0;
            $totals['currentDays'] = $isCurrentType ? (float) $row['total_days'] : 0;
            $totals['totalCount'] = $totals['pastCount'] + $totals['currentCount'];
            $totals['totalDays'] = $totals['pastDays'] + $totals['currentDays'];
        }
        unset($totals);

        $row['_leave_summary'] = $summary;
        if ($lastLeave !== null) $row['_last_leave'] = $lastLeave;
    }
    unset($row);

    return $rows;
}

function find_leave(PDO $database, string $id): array
{
    $statement = $database->prepare('SELECT * FROM leave_requests WHERE id = ? AND deleted_at IS NULL LIMIT 1');
    $statement->execute([$id]);
    $row = $statement->fetch();
    if (!$row) api_error('ไม่พบใบลา', 404, 'leave_not_found');
    return $row;
}

function add_workflow_notification(PDO $database, string $userId, string $title, string $message, string $relatedId): void
{
    $statement = $database->prepare('INSERT INTO notifications (user_id, title, message, module, related_id) VALUES (?, ?, ?, ?, ?)');
    $statement->execute([$userId, $title, $message, 'leave', $relatedId]);
}

function notify_leave_user(PDO $database, string $userId, string $title, array $fields, string $relatedId, bool $bilingual = false): void
{
    $notificationTitle = $bilingual ? mmv_bilingual_notification_title($title) : $title;
    $notificationFields = $bilingual ? mmv_bilingual_notification_fields($fields) : $fields;
    $parts = [];
    foreach ($notificationFields as $label => $value) $parts[] = $label . ': ' . $value;
    add_workflow_notification($database, $userId, $notificationTitle, implode(' • ', $parts), $relatedId);
    line_notify_linked_users($database, [$userId], $notificationTitle, $notificationFields);
}

if (($_GET['sick_notices'] ?? '') === '1') {
    require_once __DIR__ . '/sick-leave-notices.php';
    sick_notice_endpoint($database, $currentUser, $method, workflow_assignee('pipe-leave', 2, 'MMV14'));
}

if ($method === 'GET') {
    if ((string) ($currentUser['id'] ?? '') === $foreignLeaveReviewerId && !can_view_all_leave_records($currentUser, $leaveApprovers)) {
        $statement = $database->prepare(
            "SELECT leave_requests.* FROM leave_requests
             WHERE leave_requests.deleted_at IS NULL
               AND (leave_requests.user_id = ? OR (
                   LOWER(TRIM(leave_requests.department)) = 'กลุ่มงาน english program'
                   AND EXISTS (SELECT 1 FROM users WHERE BINARY users.id = BINARY leave_requests.user_id
                               AND users.personnel_type = 'ครูต่างชาติ')
               ))
             ORDER BY leave_requests.created_at DESC"
        );
        $statement->execute([(string) $currentUser['id']]);
        $rows = $statement->fetchAll();
    } elseif (can_view_all_leave_records($currentUser, $leaveApprovers)) {
        $rows = $database->query('SELECT * FROM leave_requests WHERE deleted_at IS NULL ORDER BY created_at DESC')->fetchAll();
    } else {
        // A personnel account can read only records tied to its immutable user ID.
        // Never fall back to a display name because names can change or be duplicated.
        $statement = $database->prepare(
            'SELECT * FROM leave_requests WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC'
        );
        $statement->execute([$currentUser['id']]);
        $rows = $statement->fetchAll();
    }
    $rows = enrich_leave_history($database, $rows);
    // Stage the response on disk once it exceeds 2 MiB, so large attachments
    // do not require a second, full copy of the list in PHP memory.
    $response = fopen('php://temp/maxmemory:2097152', 'w+b');
    if ($response === false) {
        api_error('ไม่สามารถเตรียมข้อมูลใบลาได้', 500, 'leave_response_failed');
    }

    try {
        $write = static function (string $chunk) use ($response): void {
            if (fwrite($response, $chunk) !== strlen($chunk)) {
                throw new RuntimeException('Could not write leave list response');
            }
        };
        $write('{"status":"success","data":[');
        $separator = '';
        foreach ($rows as $index => $row) {
            $encoded = json_encode(leave_payload($row), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            $write($separator);
            $write($encoded);
            $separator = ',';
            unset($rows[$index], $row, $encoded);
        }
        $write(']}');
        if (!rewind($response)) {
            throw new RuntimeException('Could not rewind leave list response');
        }
    } catch (RuntimeException | JsonException $exception) {
        fclose($response);
        error_log('Leave list response failed: ' . $exception->getMessage());
        api_error('ไม่สามารถเตรียมข้อมูลใบลาได้', 500, 'leave_response_failed');
    }

    fpassthru($response);
    fclose($response);
    exit;
}

require_method('POST');
require_csrf();
$input = json_body();
$action = (string) ($input['action'] ?? '');

if ($action === 'return_to_reviewer') {
    if ((string) $currentUser['id'] !== workflow_assignee('pipe-leave', 2, 'MMV14')) {
        api_error('เฉพาะเลขานุการระบบลาเท่านั้นที่ส่งใบลากลับได้', 403, 'forbidden');
    }
    $id = trim((string) ($input['leaveId'] ?? ''));
    $reason = trim((string) ($input['reason'] ?? ''));
    if ($reason === '' || mb_strlen($reason) > 500) {
        api_error('กรุณาระบุเหตุผลการส่งกลับ 1–500 ตัวอักษร', 422, 'invalid_return_reason');
    }
    if (!$database->query("SHOW COLUMNS FROM leave_requests LIKE 'review_returns'")->fetchColumn()) {
        try {
            $database->exec('ALTER TABLE leave_requests ADD COLUMN review_returns JSON NULL');
        } catch (PDOException $error) {
            if ((int) ($error->errorInfo[1] ?? 0) !== 1060) throw $error;
        }
    }
    $database->beginTransaction();
    try {
        $lock = $database->prepare('SELECT * FROM leave_requests WHERE id = ? AND deleted_at IS NULL FOR UPDATE');
        $lock->execute([$id]);
        $leave = $lock->fetch();
        $previousReview = $leave ? leave_json($leave['admin_review']) : null;
        if (!$leave || $leave['status'] !== 'pending' || $leave['current_stage'] !== 'deputy_approval'
            || ($previousReview['status'] ?? '') !== 'approved'
            || !empty($leave['deputy_approval']) || !empty($leave['director_approval'])
            || (int) ($input['requestVersion'] ?? 0) !== (int) $leave['request_version']) {
            $database->rollBack();
            api_error('ส่งกลับได้เฉพาะใบลาที่รอรองผู้อำนวยการพิจารณา กรุณาตรวจสถานะล่าสุด', 409, 'stale_leave');
        }
        $reviewerId = leave_approver_for($database, $leaveApprovers, $foreignLeaveReviewerId, 'admin_review', $leave);
        $history = leave_json($leave['review_returns'] ?? null) ?? [];
        $history[] = ['reason' => $reason, 'returnedBy' => (string) $currentUser['name'],
            'returnedById' => (string) $currentUser['id'], 'returnedAt' => date(DATE_ATOM), 'previousReview' => $previousReview];
        $update = $database->prepare("UPDATE leave_requests SET review_returns = ?, admin_review = NULL,
            current_stage = 'admin_review', request_version = request_version + 1, request_updated_at = NOW() WHERE id = ?");
        $update->execute([json_encode($history, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $id]);
        foreach (array_unique([$reviewerId, (string) $leave['user_id']]) as $recipientId) {
            add_workflow_notification($database, $recipientId, 'ใบลาถูกส่งกลับให้ตรวจสอบใหม่', "ใบลา {$id} ถูกส่งกลับให้ตรวจสอบใหม่", $id);
        }
        $database->commit();
    } catch (Throwable $error) {
        if ($database->inTransaction()) $database->rollBack();
        throw $error;
    }
    $updated = enrich_leave_history($database, [find_leave($database, $id)]);
    api_respond(['status' => 'success', 'data' => leave_payload($updated[0])]);
}

if ($action === 'cancel_approved') {
    if (($currentUser['role'] ?? '') !== 'director') {
        api_error('เฉพาะผู้อำนวยการเท่านั้นที่ยกเลิกใบลาได้', 403, 'forbidden');
    }
    $leaveId = trim((string) ($input['leaveId'] ?? ''));
    $reason = trim((string) ($input['reason'] ?? ''));
    if ($reason === '' || mb_strlen($reason) > 500) {
        api_error('กรุณาระบุเหตุผลการยกเลิก 1–500 ตัวอักษร', 422, 'invalid_cancellation_reason');
    }
    $leave = find_leave($database, $leaveId);
    $cancellation = json_encode([
        'reason' => $reason,
        'byId' => (string) $currentUser['id'],
        'byName' => (string) $currentUser['name'],
        'at' => date(DATE_ATOM),
    ], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $reviewerId = is_ep_leave_request($database, $leave)
        ? $foreignLeaveReviewerId
        : workflow_assignee('pipe-leave', 3, 'MMV14');
    $recipients = array_unique(array_filter([
        (string) $leave['user_id'],
        $reviewerId,
        workflow_assignee('pipe-leave', 4, 'MMV04'),
        workflow_assignee('pipe-leave', 2, 'MMV14'),
    ]));
    $database->beginTransaction();
    try {
        $update = $database->prepare(
            "UPDATE leave_requests SET status = 'cancelled', current_stage = 'cancelled', cancellation = ?
             WHERE id = ? AND status = 'approved' AND deleted_at IS NULL"
        );
        $update->execute([$cancellation, $leaveId]);
        if ($update->rowCount() !== 1) {
            $database->rollBack();
            api_error('ยกเลิกได้เฉพาะใบลาที่อนุมัติแล้ว', 409, 'stale_leave');
        }
        foreach ($recipients as $recipientId) {
            add_workflow_notification($database, $recipientId, 'ผู้อำนวยการยกเลิกใบลาแล้ว',
                "ใบลา {$leaveId} ของ {$leave['user_name']} วันที่ {$leave['start_date']} ถึง {$leave['end_date']} เหตุผล: {$reason}", $leaveId);
        }
        $database->commit();
    } catch (Throwable $error) {
        if ($database->inTransaction()) $database->rollBack();
        throw $error;
    }
    $updated = enrich_leave_history($database, [find_leave($database, $leaveId)]);
    api_respond(['status' => 'success', 'data' => leave_payload($updated[0])]);
}

if ($action === 'create') {
    foreach (['leaveType', 'startDate', 'endDate', 'reason'] as $field) {
        if (trim((string) ($input[$field] ?? '')) === '') api_error('กรุณากรอกข้อมูลใบลาให้ครบถ้วน', 422, 'validation_error');
    }
    $duplicate = $database->prepare(
        "SELECT id FROM leave_requests
         WHERE user_id = ? AND leave_type = ? AND deleted_at IS NULL
           AND status IN ('pending','approved') AND start_date <= ? AND end_date >= ?
         ORDER BY created_at DESC LIMIT 1"
    );
    $duplicate->execute([$currentUser['id'], $input['leaveType'], $input['endDate'], $input['startDate']]);
    $duplicateId = $duplicate->fetchColumn();
    if ($duplicateId) api_error("มีใบลาประเภทเดียวกันในช่วงวันที่นี้แล้ว เลขที่ {$duplicateId} กรุณาเปิดตรวจสอบรายการเดิม", 409, 'duplicate_request');
    $schedule = null;
    if (array_key_exists('leaveSchedule', $input)) {
        try { $schedule = leave_schedule_validate($input['leaveSchedule'], (string)$input['startDate'], (string)$input['endDate']); }
        catch (InvalidArgumentException $error) { api_error($error->getMessage(), 422, 'invalid_days'); }
    }
    $totalDays = $schedule !== null ? $schedule['total'] : max(1, (int) ($input['totalDays'] ?? 1));
    $id = 'LR-' . date('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
    $period = current_academic_period($database);
    $statement = $database->prepare(
        'INSERT INTO leave_requests
         (id, user_id, user_name, user_position, department, organization, written_at, leave_type,
          other_leave_details, start_date, end_date, total_days, reason, contact_address, contact_phone,
          leave_stats, signature_url, attachments, academic_year, semester, leave_schedule, current_stage) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'secretary_ack\')'
    );
    $statement->execute([
        $id, $currentUser['id'], $currentUser['name'], $currentUser['position'] ?? '', $currentUser['department'] ?? '',
        trim((string) ($input['organization'] ?? '')), trim((string) ($input['writtenAt'] ?? '')),
        $input['leaveType'], trim((string) ($input['otherLeaveDetails'] ?? '')) ?: null,
        $input['startDate'], $input['endDate'], $totalDays, trim((string) $input['reason']),
        trim((string) ($input['contactAddress'] ?? '')), trim((string) ($input['contactPhone'] ?? '')),
        json_encode($input['leaveStats'] ?? null, JSON_UNESCAPED_UNICODE), $input['signatureUrl'] ?? null,
        json_encode($input['attachments'] ?? [], JSON_UNESCAPED_UNICODE),
        $period['academicYear'], $period['semester'], $schedule !== null ? json_encode($schedule['days'], JSON_UNESCAPED_UNICODE) : null,
    ]);
    $created = find_leave($database, $id);
    $isForeignLeave = is_foreign_leave_request($database, $created);
    $firstApproverId = leave_approver_for($database, $leaveApprovers, $foreignLeaveReviewerId, 'secretary_ack', $created);
    notify_leave_user($database, $firstApproverId, 'มีใบลาใหม่รอตรวจสอบ', [
        'เลขที่' => $id, 'ผู้ยื่น' => $currentUser['name'], 'ประเภท' => $input['leaveType'],
        'วันที่' => $input['startDate'] . ' ถึง ' . $input['endDate'], 'จำนวน' => $totalDays . ' วัน',
    ], $id, $isForeignLeave);
    $enriched = enrich_leave_history($database, [$created]);
    api_respond(['status' => 'success', 'data' => leave_payload($enriched[0])], 201);
}

if ($action === 'delete') {
    $leaveId = trim((string) ($input['leaveId'] ?? ''));
    if ($leaveId === '') api_error('ไม่พบรหัสใบลาที่ต้องการลบ', 422, 'validation_error');

    $database->beginTransaction();
    try {
        $statement = $database->prepare('SELECT * FROM leave_requests WHERE id = ? AND deleted_at IS NULL FOR UPDATE');
        $statement->execute([$leaveId]);
        $leave = $statement->fetch();
        if (!$leave) api_error('ไม่พบใบลา', 404, 'leave_not_found');
        if ((string) $leave['user_id'] !== (string) $currentUser['id']) {
            api_error('ลบได้เฉพาะใบลาของตนเอง', 403, 'forbidden');
        }
        if (!pending_request_editable('leave', $leave)) {
            api_error('ลบไม่ได้ เนื่องจากเลขานุการรับทราบหรือเริ่มดำเนินการแล้ว', 409, 'leave_processing_started');
        }

        $update = $database->prepare('UPDATE leave_requests SET deleted_at = NOW(), deleted_by = ? WHERE id = ? AND deleted_at IS NULL');
        $update->execute([(string) $currentUser['id'], $leaveId]);
        $notifications = $database->prepare("DELETE FROM notifications WHERE module = 'leave' AND related_id = ?");
        $notifications->execute([$leaveId]);
        $database->commit();
        api_respond(['status' => 'success', 'data' => ['id' => $leaveId]]);
    } catch (Throwable $error) {
        if ($database->inTransaction()) $database->rollBack();
        throw $error;
    }
}

if (in_array($action, ['acknowledge_secretary', 'review', 'approve_deputy', 'approve_director', 'reject'], true)) {
    $leave = pending_request_processing_lock($database,'leave',(string)($input['leaveId']??''),$input);
    $expectedStage = $action === 'acknowledge_secretary' ? 'secretary_ack' : ($action === 'review' ? 'admin_review' : ($action === 'approve_deputy' ? 'deputy_approval' : ($action === 'approve_director' ? 'director_approval' : (string) ($input['stage'] ?? ''))));
    if (($leave['status'] ?? '') !== 'pending' || ($leave['current_stage'] ?? '') !== $expectedStage) api_error('สถานะใบลาถูกเปลี่ยนไปแล้ว', 409, 'stale_leave');
    $expectedApproverId = leave_approver_for($database, $leaveApprovers, $foreignLeaveReviewerId, $expectedStage, $leave);
    if (($currentUser['id'] ?? '') !== $expectedApproverId) api_error('รายการนี้ไม่ใช่ขั้นตอนลงนามของคุณ', 403, 'forbidden');
    $isForeignLeave = is_foreign_leave_request($database, $leave);
    if ($expectedStage === 'secretary_ack' && $action === 'reject') api_error('เลขานุการมีหน้าที่รับทราบและส่งต่อเท่านั้น', 422, 'secretary_ack_only');
    $review = json_encode([
        'approvedBy' => $currentUser['name'], 'approverRole' => $currentUser['position'] ?? '', 'date' => date('Y-m-d'),
        'comment' => trim((string) ($input['comment'] ?? '')), 'status' => $action === 'reject' ? 'rejected' : 'approved',
        'signatureUrl' => $input['signatureUrl'] ?? null,
    ], JSON_UNESCAPED_UNICODE);
    $column = $expectedStage === 'secretary_ack' ? 'secretary_ack' : ($expectedStage === 'admin_review' ? 'admin_review' : ($expectedStage === 'deputy_approval' ? 'deputy_approval' : 'director_approval'));
    if ($action === 'reject') {
        $sql = "UPDATE leave_requests SET $column = ?, status = 'rejected', current_stage = 'rejected' WHERE id = ? AND status = 'pending' AND current_stage = ?";
        $database->prepare($sql)->execute([$review, $leave['id'], $expectedStage]);
        notify_leave_user($database, (string) $leave['user_id'], 'ใบลาไม่ได้รับการอนุมัติ', [
            'เลขที่' => $leave['id'], 'ผู้ยื่น' => $leave['user_name'], 'ประเภท' => $leave['leave_type'],
            'จำนวน' => $leave['total_days'] . ' วัน', 'วันที่' => $leave['start_date'] . ' ถึง ' . $leave['end_date'],
            'ดำเนินการโดย' => $currentUser['name'],
        ], (string) $leave['id'], $isForeignLeave);
    } else {
        $nextStage = $expectedStage === 'secretary_ack' ? 'admin_review' : ($expectedStage === 'admin_review' ? 'deputy_approval' : ($expectedStage === 'deputy_approval' ? 'director_approval' : 'academic_substitute'));
        $status = $expectedStage === 'director_approval' ? 'approved' : 'pending';
        $sql = "UPDATE leave_requests SET $column = ?, status = ?, current_stage = ? WHERE id = ? AND status = 'pending' AND current_stage = ?";
        $database->prepare($sql)->execute([$review, $status, $nextStage, $leave['id'], $expectedStage]);
        $recipient = $expectedStage === 'director_approval'
            ? (string) $leave['user_id']
            : leave_approver_for($database, $leaveApprovers, $foreignLeaveReviewerId, $nextStage, $leave);
        $title = $expectedStage === 'director_approval' ? 'ใบลาได้รับการอนุมัติแล้ว' : 'มีใบลารอลงนามขั้นถัดไป';
        notify_leave_user($database, $recipient, $title, [
            'เลขที่' => $leave['id'], 'ผู้ยื่น' => $leave['user_name'], 'ประเภท' => $leave['leave_type'],
            'จำนวน' => $leave['total_days'] . ' วัน', 'วันที่' => $leave['start_date'] . ' ถึง ' . $leave['end_date'],
            'ดำเนินการโดย' => $currentUser['name'],
        ], (string) $leave['id'], $isForeignLeave);
    }
    pending_request_processing_commit($database,'leave',(string)$leave['id']);
    $enriched = enrich_leave_history($database, [find_leave($database, (string) $leave['id'])]);
    api_respond(['status' => 'success', 'data' => leave_payload($enriched[0])]);
}

api_error('ไม่รู้จักคำสั่งที่ร้องขอ', 400, 'unknown_action');
