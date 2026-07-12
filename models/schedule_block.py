import json
from models.database import row_to_dict

class ScheduleBlock:
    def __init__(self, id, title, start_time, end_time, block_type, associated_task_ids=None):
        self.id = id
        self.title = title
        self.start_time = start_time
        self.end_time = end_time
        self.block_type = block_type
        self.associated_task_ids = associated_task_ids or []

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'startTime': self.start_time,
            'endTime': self.end_time,
            'type': self.block_type,
            'associatedTaskIds': self.associated_task_ids
        }

    @classmethod
    def get_all(cls, conn, user_id):
        rows = conn.execute("SELECT * FROM schedule_blocks WHERE user_id = ?", (user_id,)).fetchall()
        schedule = []
        for s_row in rows:
            s = row_to_dict(s_row)
            associated_task_ids = json.loads(s['associated_task_ids']) if s.get('associated_task_ids') else []
            schedule.append(cls(
                id=s['id'],
                title=s['title'],
                start_time=s['start_time'],
                end_time=s['end_time'],
                block_type=s['block_type'],
                associated_task_ids=associated_task_ids
            ))
        return schedule

    @classmethod
    def reset_and_update(cls, conn, user_id, schedule_blocks_data):
        conn.execute("DELETE FROM schedule_blocks WHERE user_id = ?", (user_id,))
        for idx, sb in enumerate(schedule_blocks_data):
            # Ensure unique block ID across users
            raw_id = sb.get("id", f"block-{idx}")
            block_id = f"u{user_id}-{raw_id}" if not raw_id.startswith(f"u{user_id}-") else raw_id
            conn.execute("""
            INSERT INTO schedule_blocks (id, user_id, title, start_time, end_time, block_type, associated_task_ids)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                block_id,
                user_id,
                sb.get("title", "Focus Block"),
                sb.get("startTime", "09:00"),
                sb.get("endTime", "09:30"),
                sb.get("type", "Focus"),
                json.dumps(sb.get("associatedTaskIds", []))
            ))
        conn.commit()
