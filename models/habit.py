from datetime import datetime, timedelta
from models.database import row_to_dict

class Habit:
    def __init__(self, id, title, frequency, streak=0, last_completed=None, history=None):
        self.id = id
        self.title = title
        self.frequency = frequency
        self.streak = streak
        self.last_completed = last_completed
        self.history = history or []

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'frequency': self.frequency,
            'streak': self.streak,
            'last_completed': self.last_completed,
            'history': self.history
        }

    @classmethod
    def get_all(cls, conn, user_id):
        rows = conn.execute("SELECT * FROM habits WHERE user_id = ?", (user_id,)).fetchall()
        habits = []
        for h_row in rows:
            h = row_to_dict(h_row)
            history_rows = conn.execute("SELECT completed_date FROM habit_history WHERE habit_id = ?", (h['id'],)).fetchall()
            history_dates = [hr['completed_date'] for hr in history_rows]
            habits.append(cls(
                id=h['id'],
                title=h['title'],
                frequency=h['frequency'],
                streak=h['streak'],
                last_completed=h['last_completed'],
                history=history_dates
            ))
        return habits

    @classmethod
    def create(cls, conn, user_id, title, frequency):
        cursor = conn.cursor()
        cursor.execute("""
        INSERT INTO habits (user_id, title, frequency, streak, last_completed)
        VALUES (?, ?, ?, 0, NULL)
        """, (user_id, title, frequency))
        conn.commit()
        return cursor.lastrowid

    @classmethod
    def toggle(cls, conn, habit_id, date_str):
        # Check if already completed on this date
        hist = conn.execute("""
        SELECT id FROM habit_history 
        WHERE habit_id = ? AND completed_date = ?
        """, (habit_id, date_str)).fetchone()
        
        if hist:
            conn.execute("DELETE FROM habit_history WHERE id = ?", (hist["id"],))
            completed = False
        else:
            conn.execute("""
            INSERT INTO habit_history (habit_id, completed_date)
            VALUES (?, ?)
            """, (habit_id, date_str))
            completed = True
            
        conn.commit()
        
        # Calculate new streak
        history_rows = conn.execute("""
        SELECT completed_date FROM habit_history 
        WHERE habit_id = ? ORDER BY completed_date DESC
        """, (habit_id,)).fetchall()
        
        dates = [r["completed_date"] for r in history_rows]
        streak = cls.calculate_streak(dates, date_str)
        
        conn.execute("""
        UPDATE habits 
        SET streak = ?, last_completed = ?
        WHERE id = ?
        """, (streak, date_str if completed else None, habit_id))
        conn.commit()
        
        return completed, streak

    @staticmethod
    def calculate_streak(completed_dates, today_str):
        if not completed_dates:
            return 0
        
        unique_dates = sorted(list(set(completed_dates)), reverse=True)
        today = datetime.strptime(today_str, "%Y-%m-%d")
        yesterday_str = (today - timedelta(days=1)).strftime("%Y-%m-%d")
        
        if today_str not in unique_dates and yesterday_str not in unique_dates:
            return 0
            
        streak = 0
        check_date = today if today_str in unique_dates else today - timedelta(days=1)
        
        while True:
            check_str = check_date.strftime("%Y-%m-%d")
            if check_str in unique_dates:
                streak += 1
                check_date -= timedelta(days=1)
            else:
                break
                
        return streak

    @classmethod
    def delete(cls, conn, habit_id):
        conn.execute("DELETE FROM habits WHERE id = ?", (habit_id,))
        conn.execute("DELETE FROM habit_history WHERE habit_id = ?", (habit_id,))
        conn.commit()
