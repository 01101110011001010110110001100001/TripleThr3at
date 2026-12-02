import os
from pathlib import Path
from dotenv import load_dotenv
import mysql.connector
load_dotenv(Path(__file__).resolve().parent.parent / '.env')
load_dotenv(Path(__file__).resolve().parent / '.env')
def get_connection():
    return mysql.connector.connect(host=os.getenv('DB_HOST','localhost'),port=int(os.getenv('DB_PORT','3306')),user=os.getenv('DB_USER','root'),password=os.getenv('DB_PASSWORD',''),database=os.getenv('DB_NAME','hockey_training_assistant'))
