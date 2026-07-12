import os
import json
import logging
from pathlib import Path
from flask import Flask, jsonify, request, render_template, session, redirect, url_for
from pydantic import BaseModel, Field
from typing import List, Optional
from google import genai
from google.genai import types
from dotenv import load_dotenv

import models

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(dotenv_path=BASE_DIR / ".env.local", override=False)
load_dotenv(dotenv_path=BASE_DIR / ".env", override=False)

# Initialize Database
models.init_db()

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "prod-session-cookie-key-secret-123")
logging.basicConfig(level=logging.INFO)

# Structured Output Schemas for Gemini 2.5/1.5 API using google-genai
class TaskPriority(BaseModel):
    id: str = Field(description="The original task ID string being evaluated")
    aiPriorityScore: int = Field(description="A score from 1 to 100 representing importance and urgency combined")
    aiPriorityLabel: str = Field(description="Must be one of: 'Critical', 'Urgent', 'Focus', 'Backlog'")
    aiReasoning: str = Field(description="Brief scientific or psychological reasoning for this priority score and peak hours alignment")
    optimalTimeBlock: str = Field(description="Suggest a block category: e.g. 'Morning Deep Work', 'Midday Admin Sprint', 'Evening Wind-down'")
    suggestedFocusInterval: int = Field(description="Suggested single focus session length in minutes (e.g. 25, 50, 90)")

class SuggestedBlock(BaseModel):
    id: str = Field(description="A generated unique ID for the block (e.g., 'block-1', 'block-2')")
    title: str = Field(description="Visual title of the block (e.g., 'Planning & Alignment', 'Deep Work: Coding Session', 'Circadian Recharge Break')")
    startTime: str = Field(description="Start time in HH:MM format (e.g. '09:00')")
    endTime: str = Field(description="End time in HH:MM format (e.g. '10:30')")
    type: str = Field(description="Must be one of: 'Focus', 'Break', 'Admin', 'Habit', 'Planning'")
    associatedTaskIds: List[str] = Field(description="List of task IDs to tackle in this specific block")

class RecommendationResponse(BaseModel):
    prioritizedTasks: List[TaskPriority]
    suggestedSchedule: List[SuggestedBlock]
    aiTips: List[str]


# Lazy client initializer to prevent crashes on startup if key is missing
def get_gemini_client():
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        raise ValueError(
            "GEMINI_API_KEY (or GOOGLE_API_KEY) environment variable is required. "
            "Create a .env.local or .env file in the project root, or set the variable in your shell."
        )
    return genai.Client(api_key=api_key)


# --- Web Frontend Endpoint ---
@app.route("/")
def index():
    if not session.get("user_id"):
        return render_template("login.html")
    # Serve index.html from the templates folder
    return render_template("index.html")


# --- API Endpoints ---

# Health Check
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "healthy", "platform": "Flask + SQLite (MySQL Ready)"})


# --- Authentication Endpoints ---

# Register User
@app.route("/api/register", methods=["POST"])
def register():
    data = request.json or {}
    username = data.get("username", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "").strip()
    if not username or not email or not password:
        return jsonify({"error": "Username, email and password are required"}), 400
    
    conn = models.get_db_connection()
    try:
        # Check if user already exists
        existing = models.User.get_by_username(conn, username)
        if existing:
            return jsonify({"error": "Username already taken"}), 400
        existing_email = models.User.get_by_email(conn, email)

        if existing_email:
            return jsonify({"error": "Email already registered"}), 400
        
        # Create user
        user_id = models.User.create(conn, username, email, password)        
        # Create default profile for user
        models.Profile.create_default(conn, user_id)
        
        # Log them in automatically
        session["user_id"] = user_id
        session["username"] = username
        return jsonify({"success": True, "message": "User registered successfully"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Login User
@app.route("/api/login", methods=["POST"])
def login():
    data = request.json or {}
    username = data.get("username", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "").strip()
    if not username or not email or not password:
        return jsonify({"error": "Username, email and password are required"}), 400
    
    conn = models.get_db_connection()
    try:
        user = models.User.get_by_username_and_email(conn, username, email)
        if not user or not user.verify_password(password):
            return jsonify({"error": "Invalid username, email or password"}), 401

        # Set session variables
        session["user_id"] = user.id
        session["username"] = user.username
        return jsonify({"success": True, "message": "Logged in successfully"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Logout User
@app.route("/api/logout", methods=["POST", "GET"])
def logout():
    session.clear()
    return jsonify({"success": True, "message": "Logged out successfully"})

# Change Password
@app.route("/api/change-password", methods=["POST"])
def change_password():

    user_id = session.get("user_id")

    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.json or {}

    current_password = data.get("current_password", "").strip()
    new_password = data.get("new_password", "").strip()

    if not current_password or not new_password:
        return jsonify({"error": "All fields are required"}), 400

    conn = models.get_db_connection()

    try:

        user = models.User.get_by_id(conn, user_id)

        if not user:
            return jsonify({"error": "User not found"}), 404

        if not user.verify_password(current_password):
            return jsonify({"error": "Current password is incorrect"}), 400

        if current_password == new_password:
            return jsonify({"error": "New password must be different"}), 400

        models.User.update_password(conn, user_id, new_password)

        return jsonify({
            "success": True,
            "message": "Password updated successfully."
        })

    except Exception as e:

        return jsonify({
            "error": str(e)
        }), 500

    finally:

        conn.close()

# Get All Workload Data
@app.route("/api/data", methods=["GET"])
def get_data():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    
    conn = models.get_db_connection()
    try:
        profile_obj = models.Profile.get(conn, user_id)
        if not profile_obj:
            models.Profile.create_default(conn, user_id)
            profile_obj = models.Profile.get(conn, user_id)
        profile_dict = profile_obj.to_dict() if profile_obj else None
        
        tasks = [t.to_dict() for t in models.Task.get_all(conn, user_id)]
        habits = [h.to_dict() for h in models.Habit.get_all(conn, user_id)]
        schedule = [s.to_dict() for s in models.ScheduleBlock.get_all(conn, user_id)]
        tips = models.AITip.get_all(conn, user_id)
        
        return jsonify({
            "profile": profile_dict,
            "tasks": tasks,
            "habits": habits,
            "dailySchedule": schedule,
            "aiTips": tips
        })
    finally:
        conn.close()


# Update Profile
@app.route("/api/profile", methods=["POST"])
def update_profile():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    conn = models.get_db_connection()
    try:
        models.Profile.update(
            conn,
            user_id,
            data.get("peak_energy", "morning"),
            data.get("work_hours", 8),
            data.get("user_goal", ""),
            data.get("technique", "pomodoro")
        )
        return jsonify({"success": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Add a Task
@app.route("/api/tasks", methods=["POST"])
def add_task():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    conn = models.get_db_connection()
    try:
        new_id = models.Task.create(
            conn,
            user_id,
            data.get("title"),
            data.get("description", ""),
            data.get("priority", "Medium"),
            data.get("category", "Work"),
            data.get("duration", 30),
            data.get("due_date", "")
        )
        return jsonify({"success": True, "id": new_id})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Toggle Task Completion
@app.route("/api/tasks/toggle", methods=["POST"])
def toggle_task():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    task_id = data.get("id")
    conn = models.get_db_connection()
    try:
        new_status = models.Task.toggle(conn, task_id)
        if new_status is None:
            return jsonify({"error": "Task not found"}), 404
        return jsonify({"success": True, "completed": new_status})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Delete Task
@app.route("/api/tasks/delete", methods=["POST"])
def delete_task():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    task_id = data.get("id")
    conn = models.get_db_connection()
    try:
        models.Task.delete(conn, task_id)
        return jsonify({"success": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Add a Habit
@app.route("/api/habits", methods=["POST"])
def add_habit():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    conn = models.get_db_connection()
    try:
        new_id = models.Habit.create(
            conn,
            user_id,
            data.get("title"),
            data.get("frequency", "daily")
        )
        return jsonify({"success": True, "id": new_id})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Toggle Habit Completion for a Specific Date
@app.route("/api/habits/toggle", methods=["POST"])
def toggle_habit():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    habit_id = data.get("id")
    date_str = data.get("date") # YYYY-MM-DD
    
    conn = models.get_db_connection()
    try:
        completed, streak = models.Habit.toggle(conn, habit_id, date_str)
        return jsonify({"success": True, "streak": streak, "completed": completed})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# Delete Habit
@app.route("/api/habits/delete", methods=["POST"])
def delete_habit():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json or {}
    habit_id = data.get("id")
    conn = models.get_db_connection()
    try:
        models.Habit.delete(conn, habit_id)
        return jsonify({"success": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# AI Workload prioritization & daily scheduling agent
@app.route("/api/ai/prioritize", methods=["POST"])
def ai_prioritize():
    user_id = session.get("user_id")
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    conn = models.get_db_connection()
    try:
        # Load tasks
        all_tasks = models.Task.get_all(conn, user_id)
        tasks = [t for t in all_tasks if not t.completed]
        
        if not tasks:
            return jsonify({"error": "Please create at least one pending task first before calling the AI planner."}), 400
            
        # Load habits
        habits = models.Habit.get_all(conn, user_id)
        
        # Load profile
        profile_obj = models.Profile.get(conn, user_id)
        if not profile_obj:
            models.Profile.create_default(conn, user_id)
            profile_obj = models.Profile.get(conn, user_id)
        profile = profile_obj.to_dict()
        
        ai = get_gemini_client()
        
        system_instruction = f"""You are an elite productivity coach and cognitive performance architect.
Your mission is to take a user's raw tasks, ongoing habits, and productivity profile, then synthesize a perfectly optimized, prioritized workload and structured daily focus schedule.

Key Scheduling Guidelines:
1. Circadian Energy Matching: High-priority, deep-thinking tasks should align with their peak energy time ({profile['peak_energy']}).
2. Time-Blocking Structure: Create logical blocks (e.g. 90-minute Deep Work, 30-minute Admin triage, 15-minute Recharge Breaks) with specific start and end times.
3. Habit Integration: Seamlessly embed their habits into logical daily routine slots (e.g., morning habits before Deep Work, reflection habits during evening planning).
4. Task Clustering: Similar tasks should be grouped into specific blocks.
5. Breaks and Buffer: Ensure there are adequate breaks.
6. Optimal Focus Intervals: Recommend focus durations (e.g., 25m or 50m intervals) based on task intensity."""

        user_prompt = f"""Here is my current workload data:
Tasks:
{json.dumps([{ 'id': str(t.id), 'title': t.title, 'description': t.description or '', 'dueDate': t.due_date or 'No deadline', 'duration': t.duration, 'category': t.category } for t in tasks], indent=2)}

Habits:
{json.dumps([{ 'id': str(h.id), 'title': h.title, 'frequency': h.frequency, 'streak': h.streak } for h in habits], indent=2)}

My Profile:
- Peak Energy Time: {profile['peak_energy']}
- Target Working Hours: {profile['work_hours']} hours
- Preferred Focus Technique: {profile['technique']}

Analyze these inputs, calculate smart prioritization scores (1 to 100), assign labels ('Critical', 'Urgent', 'Focus', 'Backlog') with scientific/empowering productivity reasoning, and schedule a complete, realistic daily agenda."""

        response = ai.models.generate_content(
            model="gemini-2.5-flash",
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=RecommendationResponse,
                temperature=0.2
            )
        )
        
        text = response.text
        if not text:
            raise ValueError("The AI model returned an empty recommendation response.")
            
        parsed = json.loads(text)
        
        # Save AI recommendations to DB using modular models
        # 1. Update task prioritization fields
        for pt in parsed.get("prioritizedTasks", []):
            try:
                task_id = int(pt["id"])
                models.Task.update_ai_priorities(
                    conn,
                    task_id,
                    pt["aiPriorityScore"],
                    pt["aiPriorityLabel"],
                    pt["aiReasoning"],
                    pt["optimalTimeBlock"],
                    pt["suggestedFocusInterval"]
                )
            except Exception as e:
                logging.error(f"Error updating task priorities for ID {pt.get('id')}: {e}")
                
        # 2. Reset and update daily schedule blocks
        models.ScheduleBlock.reset_and_update(conn, user_id, parsed.get("suggestedSchedule", []))
            
        # 3. Cache AI Tips
        models.AITip.cache_all(conn, user_id, parsed.get("aiTips", []))
            
        return jsonify(parsed)
        
    except Exception as e:
        logging.error(f"Gemini AI prioriter failed: {e}")
        return jsonify({"error": f"Gemini AI prioritization failed: {str(e)}"}), 500
    finally:
        conn.close()


if __name__ == "__main__":
    # Flask will bind to port 5000 internally, and Node will proxy 3000 to 5000
    app.run(host="0.0.0.0", port=5000, debug=True)
