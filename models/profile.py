from models.database import row_to_dict

class Profile:
    def __init__(self, id, peak_energy='morning', work_hours=8, user_goal='', technique='pomodoro'):
        self.id = id
        self.peak_energy = peak_energy
        self.work_hours = work_hours
        self.user_goal = user_goal
        self.technique = technique

    def to_dict(self):
        return {
            'id': self.id,
            'peak_energy': self.peak_energy,
            'work_hours': self.work_hours,
            'user_goal': self.user_goal,
            'technique': self.technique
        }

    @classmethod
    def get(cls, conn, user_id):
        row = conn.execute("SELECT * FROM profile WHERE id = ?", (user_id,)).fetchone()
        if not row:
            return None
        d = row_to_dict(row)
        return cls(
            id=d['id'],
            peak_energy=d.get('peak_energy', 'morning'),
            work_hours=d.get('work_hours', 8),
            user_goal=d.get('user_goal', ''),
            technique=d.get('technique', 'pomodoro')
        )

    @classmethod
    def create_default(cls, conn, user_id):
        conn.execute("""
        INSERT INTO profile (id, peak_energy, work_hours, user_goal, technique)
        VALUES (?, 'morning', 8, 'Optimize daily workload and maintain habit consistency', 'pomodoro')
        """, (user_id,))
        conn.commit()

    @classmethod
    def update(cls, conn, user_id, peak_energy, work_hours, user_goal, technique):
        conn.execute("""
        UPDATE profile 
        SET peak_energy = ?, work_hours = ?, user_goal = ?, technique = ?
        WHERE id = ?
        """, (peak_energy, work_hours, user_goal, technique, user_id))
        conn.commit()
