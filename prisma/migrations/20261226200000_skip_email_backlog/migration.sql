-- Notifications piled up while nothing sent them. The schedule starts with what happens from here on,
-- not with all of those at once. SLA alerts are not affected: none was raised without the schedule.
UPDATE notification SET emailed_at = now() WHERE emailed_at IS NULL;
