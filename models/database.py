import sqlite3
import os
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("db")

MYSQL_SUPPORTED = False
try:
    import pymysql
    MYSQL_SUPPORTED = True
except ImportError:
    logger.warning("pymysql package not installed. MySQL support will be unavailable.")

DATABASE_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "todo_planner.db")

class MySQLRow:
    def __init__(self, row_tuple, colnames):
        self._row = row_tuple
        self._colnames = colnames
        self._dict = {col: val for col, val in zip(colnames, row_tuple)}

    def __getitem__(self, key):
        if isinstance(key, int):
            return self._row[key]
        return self._dict[key]

    def keys(self):
        return self._colnames

    def __iter__(self):
        return iter(self._row)

    def __len__(self):
        return len(self._row)

class MySQLCursorWrapper:
    def __init__(self, cursor):
        self.cursor = cursor
        self._colnames = []

    def execute(self, sql, parameters=None):
        sql_translated = sql.replace("?", "%s")
        self.cursor.execute(sql_translated, parameters)
        if self.cursor.description:
            self._colnames = [col[0] for col in self.cursor.description]
        return self

    @property
    def lastrowid(self):
        return self.cursor.lastrowid

    def fetchone(self):
        row = self.cursor.fetchone()
        if row is None:
            return None
        return MySQLRow(row, self._colnames)

    def fetchall(self):
        rows = self.cursor.fetchall()
        return [MySQLRow(r, self._colnames) for r in rows]

    def __iter__(self):
        return self

    def __next__(self):
        row = self.fetchone()
        if row is None:
            raise StopIteration
        return row

    def close(self):
        self.cursor.close()

class MySQLConnectionWrapper:
    def __init__(self, conn):
        self.conn = conn

    def cursor(self):
        return MySQLCursorWrapper(self.conn.cursor())

    def execute(self, sql, parameters=None):
        cursor = self.cursor()
        cursor.execute(sql, parameters)
        return cursor

    def commit(self):
        self.conn.commit()

    def rollback(self):
        self.conn.rollback()

    def close(self):
        self.conn.close()

def is_mysql_configured():
    if not MYSQL_SUPPORTED:
        return False
    host = os.environ.get("MYSQL_HOST") or os.environ.get("MYSQLHOST")
    user = os.environ.get("MYSQL_USER") or os.environ.get("MYSQLUSER")
    return bool(host and user)

def get_mysql_connection(create_db=False):
    host = os.environ.get("MYSQL_HOST") or os.environ.get("MYSQLHOST")
    user = os.environ.get("MYSQL_USER") or os.environ.get("MYSQLUSER")
    password = os.environ.get("MYSQL_PASSWORD") or os.environ.get("MYSQLPASSWORD")
    database = os.environ.get("MYSQL_DATABASE") or os.environ.get("MYSQLDATABASE") or "todo_planner"
    port_str = os.environ.get("MYSQL_PORT") or os.environ.get("MYSQLPORT") or "3306"
    try:
        port = int(port_str)
    except ValueError:
        port = 3306

    if create_db:
        # Connect to MySQL server without selecting database first
        conn = pymysql.connect(
            host=host,
            user=user,
            password=password,
            port=port,
            autocommit=True
        )
        cursor = conn.cursor()
        cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{database}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        cursor.close()
        conn.close()

    # Connect to the actual database
    conn = pymysql.connect(
        host=host,
        user=user,
        password=password,
        database=database,
        port=port,
        autocommit=True
    )
    return conn

def get_db_connection():
    if is_mysql_configured():
        try:
            conn = get_mysql_connection(create_db=False)
            return MySQLConnectionWrapper(conn)
        except Exception as e:
            logger.warning(f"Failed to connect to MySQL ({e}). Falling back to SQLite.")
    
    # SQLite fallback
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    use_mysql = is_mysql_configured()
    
    if use_mysql:
        try:
            logger.info("Initializing MySQL database...")
            get_mysql_connection(create_db=True)
            conn = get_db_connection()
        except Exception as e:
            logger.error(f"MySQL initialization failed: {e}. Falling back to SQLite.")
            use_mysql = False
            conn = sqlite3.connect(DATABASE_PATH)
            conn.row_factory = sqlite3.Row
    else:
        logger.info("Initializing SQLite database...")
        conn = sqlite3.connect(DATABASE_PATH)
        conn.row_factory = sqlite3.Row

    cursor = conn.cursor()
    
    # 1. Create users table
    if use_mysql:
        cursor.execute("""
       CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(100) UNIQUE NOT NULL,
            email VARCHAR(255) UNIQUE NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """)
    else:
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """)

    # Drop profile table if it contains CHECK constraint to transition to multi-user
    try:
        cursor.execute("DROP TABLE IF EXISTS profile")
    except Exception:
        pass

    if use_mysql:
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT,
            title VARCHAR(255) NOT NULL,
            description TEXT,
            priority VARCHAR(50) NOT NULL,
            category VARCHAR(100) NOT NULL,
            duration INT NOT NULL,
            due_date VARCHAR(50),
            completed INT DEFAULT 0,
            ai_score INT,
            ai_label VARCHAR(50),
            ai_reasoning TEXT,
            optimal_block VARCHAR(255),
            focus_interval INT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS habits (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT,
            title VARCHAR(255) NOT NULL,
            frequency VARCHAR(50) NOT NULL,
            streak INT DEFAULT 0,
            last_completed VARCHAR(50)
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS habit_history (
            id INT AUTO_INCREMENT PRIMARY KEY,
            habit_id INT NOT NULL,
            completed_date VARCHAR(50) NOT NULL,
            FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE,
            UNIQUE KEY habit_date_unique (habit_id, completed_date)
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS schedule_blocks (
            id VARCHAR(255) PRIMARY KEY,
            user_id INT,
            title VARCHAR(255) NOT NULL,
            start_time VARCHAR(50) NOT NULL,
            end_time VARCHAR(50) NOT NULL,
            block_type VARCHAR(50) NOT NULL,
            associated_task_ids TEXT
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS profile (
            id INT PRIMARY KEY,
            peak_energy VARCHAR(50) DEFAULT 'morning',
            work_hours INT DEFAULT 8,
            user_goal VARCHAR(255) DEFAULT 'Maintain healthy focus and consistency',
            technique VARCHAR(50) DEFAULT 'pomodoro'
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS ai_tips (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT,
            tip TEXT NOT NULL
        )
        """)
    else:
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            title TEXT NOT NULL,
            description TEXT,
            priority TEXT NOT NULL,
            category TEXT NOT NULL,
            duration INTEGER NOT NULL,
            due_date TEXT,
            completed INTEGER DEFAULT 0,
            ai_score INTEGER,
            ai_label TEXT,
            ai_reasoning TEXT,
            optimal_block TEXT,
            focus_interval INTEGER,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS habits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            title TEXT NOT NULL,
            frequency TEXT NOT NULL,
            streak INTEGER DEFAULT 0,
            last_completed TEXT
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS habit_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            habit_id INTEGER NOT NULL,
            completed_date TEXT NOT NULL,
            FOREIGN KEY(habit_id) REFERENCES habits(id) ON DELETE CASCADE,
            UNIQUE(habit_id, completed_date)
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS schedule_blocks (
            id TEXT PRIMARY KEY,
            user_id INTEGER,
            title TEXT NOT NULL,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            block_type TEXT NOT NULL,
            associated_task_ids TEXT
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS profile (
            id INTEGER PRIMARY KEY,
            peak_energy TEXT DEFAULT 'morning',
            work_hours INTEGER DEFAULT 8,
            user_goal TEXT DEFAULT 'Maintain healthy focus and consistency',
            technique TEXT DEFAULT 'pomodoro'
        )
        """)
        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS ai_tips (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            tip TEXT NOT NULL
        )
        """)
        
    # Helper to apply safe dynamic column additions for existing tables
    def add_column_if_not_exists(table, column, col_type):
        try:
            cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_type}")
        except Exception:
            pass

    col_type = "INT" if use_mysql else "INTEGER"
    add_column_if_not_exists("tasks", "user_id", col_type)
    add_column_if_not_exists("habits", "user_id", col_type)
    add_column_if_not_exists("schedule_blocks", "user_id", col_type)
    add_column_if_not_exists("ai_tips", "user_id", col_type)
    add_column_if_not_exists("users", "email", "VARCHAR(255)" if use_mysql else "TEXT")

    conn.commit()
    conn.close()

def row_to_dict(row):
    if row is None:
        return None
    if hasattr(row, "_dict"):
        return row._dict
    return dict(row)