from models.database import row_to_dict

class Task:
    def __init__(self, id, title, description, priority, category, duration, due_date, completed, 
                 ai_score=None, ai_label=None, ai_reasoning=None, optimal_block=None, focus_interval=None, created_at=None):
        self.id = id
        self.title = title
        self.description = description
        self.priority = priority
        self.category = category
        self.duration = duration
        self.due_date = due_date
        self.completed = completed
        self.ai_score = ai_score
        self.ai_label = ai_label
        self.ai_reasoning = ai_reasoning
        self.optimal_block = optimal_block
        self.focus_interval = focus_interval
        self.created_at = created_at

    @property
    def ai_prioritization(self):
        if self.ai_score is not None:
            return {
                'aiPriorityScore': self.ai_score,
                'aiPriorityLabel': self.ai_label,
                'aiReasoning': self.ai_reasoning,
                'optimalTimeBlock': self.optimal_block,
                'suggestedFocusInterval': self.focus_interval
            }
        return None

    def to_dict(self):
        d = {
            'id': self.id,
            'title': self.title,
            'description': self.description,
            'priority': self.priority,
            'category': self.category,
            'duration': self.duration,
            'due_date': self.due_date,
            'completed': self.completed,
            'created_at': str(self.created_at) if self.created_at else None
        }
        ai_p = self.ai_prioritization
        if ai_p:
            d['aiPrioritization'] = ai_p
        return d

    @classmethod
    def get_all(cls, conn, user_id):
        rows = conn.execute("SELECT * FROM tasks WHERE user_id = ? ORDER BY id DESC", (user_id,)).fetchall()
        tasks = []
        for r in rows:
            d = row_to_dict(r)
            tasks.append(cls(
                id=d['id'],
                title=d['title'],
                description=d['description'],
                priority=d['priority'],
                category=d['category'],
                duration=d['duration'],
                due_date=d['due_date'],
                completed=bool(d['completed']),
                ai_score=d.get('ai_score'),
                ai_label=d.get('ai_label'),
                ai_reasoning=d.get('ai_reasoning'),
                optimal_block=d.get('optimal_block'),
                focus_interval=d.get('focus_interval'),
                created_at=d.get('created_at')
            ))
        return tasks

    @classmethod
    def create(cls, conn, user_id, title, description, priority, category, duration, due_date):
        cursor = conn.cursor()
        cursor.execute("""
        INSERT INTO tasks (user_id, title, description, priority, category, duration, due_date, completed)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
        """, (user_id, title, description, priority, category, duration, due_date))
        conn.commit()
        return cursor.lastrowid

    @classmethod
    def toggle(cls, conn, task_id):
        task_row = conn.execute("SELECT completed FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not task_row:
            return None
        new_status = 1 if task_row["completed"] == 0 else 0
        conn.execute("UPDATE tasks SET completed = ? WHERE id = ?", (new_status, task_id))
        conn.commit()
        return bool(new_status)

    @classmethod
    def delete(cls, conn, task_id):
        conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        conn.commit()

    @classmethod
    def update_ai_priorities(cls, conn, task_id, score, label, reasoning, optimal_block, focus_interval):
        conn.execute("""
        UPDATE tasks 
        SET ai_score = ?, ai_label = ?, ai_reasoning = ?, optimal_block = ?, focus_interval = ?
        WHERE id = ?
        """, (score, label, reasoning, optimal_block, focus_interval, task_id))
        conn.commit()
