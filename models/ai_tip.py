class AITip:
    @classmethod
    def get_all(cls, conn, user_id):
        rows = conn.execute("SELECT tip FROM ai_tips WHERE user_id = ?", (user_id,)).fetchall()
        return [tr['tip'] for tr in rows]

    @classmethod
    def cache_all(cls, conn, user_id, tips_list):
        conn.execute("DELETE FROM ai_tips WHERE user_id = ?", (user_id,))
        for tip in tips_list:
            conn.execute("INSERT INTO ai_tips (user_id, tip) VALUES (?, ?)", (user_id, tip))
        conn.commit()
