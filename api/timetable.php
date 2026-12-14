<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET', 'POST'], true)) {
    api_error('Method not allowed', 405, 'method_not_allowed');
}
$user = $method === 'POST' ? require_roles('admin', 'director') : require_user();
if ($method === 'POST') {
    require_csrf();
}

header('Cache-Control: private, no-store');
$file = __DIR__ . '/timetable-data-2569-2.php';
if (!is_file($file)) {
    api_error('ยังไม่มีข้อมูลตารางเรียนสำหรับภาคเรียนนี้', 503, 'timetable_unavailable');
}

$source = json_decode(require $file, true, 512, JSON_THROW_ON_ERROR);
$lessons = [];
$occurrences = [];
foreach ($source['data'] as $lesson) {
    $fingerprint = hash('sha256', json_encode($lesson, JSON_THROW_ON_ERROR));
    $occurrences[$fingerprint] = ($occurrences[$fingerprint] ?? 0) + 1;
    $id = $fingerprint . '-' . $occurrences[$fingerprint];
    $lessons[$id] = ['lesson_id' => $id] + $lesson;
}

$database = require_database();
$database->exec(
    'CREATE TABLE IF NOT EXISTS timetable_teacher_overrides (
        academic_year SMALLINT UNSIGNED NOT NULL,
        semester TINYINT UNSIGNED NOT NULL,
        lesson_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        teacher_id VARCHAR(32) NOT NULL,
        teacher_name VARCHAR(255) NOT NULL,
        updated_by VARCHAR(32) NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (academic_year, semester, lesson_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
);

$database->exec(
    'CREATE TABLE IF NOT EXISTS timetable_course_overrides (
        academic_year SMALLINT UNSIGNED NOT NULL,
        semester TINYINT UNSIGNED NOT NULL,
        lesson_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        course_code VARCHAR(64) NOT NULL,
        updated_by VARCHAR(32) NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (academic_year, semester, lesson_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
);

$teachers = $database->query(
    'SELECT lesson_id, teacher_id, teacher_name FROM timetable_teacher_overrides
     WHERE academic_year = 2569 AND semester = 2'
);
foreach ($teachers as $override) {
    $id = $override['lesson_id'];
    if (isset($lessons[$id])) {
        $lessons[$id]['teacher_id'] = $override['teacher_id'];
        $lessons[$id]['teacher_name'] = $override['teacher_name'];
    }
}

$courses = $database->query(
    'SELECT lesson_id, course_code FROM timetable_course_overrides WHERE academic_year = 2569 AND semester = 2'
);
foreach ($courses as $override) {
    $id = $override['lesson_id'];
    if (isset($lessons[$id])) {
        $lessons[$id]['course_code'] = $override['course_code'];
    }
}

if ($method === 'POST') {
    $input = json_body();
    $profile = $input['schedule_profile_id'] ?? null;
    $previousCourse = $input['previous_course_code'] ?? null;
    $teacherId = $input['teacher_id'] ?? null;
    $course = $input['course_code'] ?? null;
    if (!is_string($profile) || $profile === ''
        || ($previousCourse !== null && (!is_string($previousCourse) || $previousCourse === ''))
        || ($teacherId !== null && (!is_string($teacherId) || $teacherId === ''))
        || ($course !== null && (!is_string($course) || trim($course) === '' || strlen($course) > 192 || $previousCourse === null))
        || ($teacherId === null && $course === null)) {
        api_error('กรุณาระบุตารางต้นฉบับและข้อมูลที่ต้องการเปลี่ยน', 422, 'validation_error');
    }
    $rows = array_filter($lessons, static fn(array $row): bool =>
        (string) $row['schedule_profile_id'] === $profile
        && ($previousCourse === null || $row['course_code'] === $previousCourse)
    );
    if (!$rows) {
        api_error('ไม่พบคาบเรียนตามตารางและวิชาที่เลือก', 422, 'timetable_rows_unavailable');
    }

    $teacher = null;
    if ($teacherId !== null) {
        $query = $database->prepare("SELECT id, name FROM users WHERE id = ? AND status = 'active' AND role <> 'driver' LIMIT 1");
        $query->execute([$teacherId]);
        $teacher = $query->fetch();
        if (!$teacher) {
            api_error('ไม่พบบุคลากรที่ปฏิบัติงาน', 422, 'teacher_unavailable');
        }
    }
    $saveTeacher = $database->prepare(
        'INSERT INTO timetable_teacher_overrides
           (academic_year, semester, lesson_id, teacher_id, teacher_name, updated_by)
         VALUES (2569, 2, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE teacher_id = VALUES(teacher_id), teacher_name = VALUES(teacher_name),
           updated_by = VALUES(updated_by)'
    );
    $saveCourse = $database->prepare(
        'INSERT INTO timetable_course_overrides
           (academic_year, semester, lesson_id, course_code, updated_by)
         VALUES (2569, 2, ?, ?, ?)
         ON DUPLICATE KEY UPDATE course_code = VALUES(course_code), updated_by = VALUES(updated_by)'
    );

    $database->beginTransaction();
    try {
        foreach ($rows as $id => $row) {
            if ($teacher) {
                $saveTeacher->execute([$id, $teacher['id'], $teacher['name'], $user['id']]);
                $lessons[$id]['teacher_id'] = $teacher['id'];
                $lessons[$id]['teacher_name'] = $teacher['name'];
            }
            if ($course !== null) {
                $saveCourse->execute([$id, trim($course), $user['id']]);
                $lessons[$id]['course_code'] = trim($course);
            }
        }
        $database->commit();
    } catch (Throwable $error) {
        if ($database->inTransaction()) $database->rollBack();
        throw $error;
    }
}

api_respond(['status' => 'success', 'data' => array_values($lessons)]);
