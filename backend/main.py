from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Optional
from fastapi import FastAPI, HTTPException, Depends, Header, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from mysql.connector import Error
from backend.database import get_connection
from backend import tracking

app = FastAPI(title='StickSmart API')
app.add_middleware(CORSMiddleware, allow_origins=['http://localhost:8080', 'http://127.0.0.1:8080'], allow_methods=['*'], allow_headers=['*'])

# Every request either saves all its changes or rolls them back.
@contextmanager
def db():
    connection = None
    cursor = None
    try:
        connection = get_connection()
        connection.start_transaction()
        cursor = connection.cursor(dictionary=True)
        yield cursor
        connection.commit()
    except Error as exc:
        if connection:
            connection.rollback()
        print('Database error:', exc)
        raise HTTPException(503, 'Database operation failed') from exc
    except Exception:
        if connection:
            connection.rollback()
        raise
    finally:
        if cursor:
            cursor.close()
        if connection:
            connection.close()

class WorkoutStep(BaseModel):
    drill_id: int = Field(gt=0)
    target_reps: Optional[int] = Field(default=None, ge=0)
    target_seconds: int = Field(gt=0, le=86400)

class WorkoutCreate(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    steps: list[WorkoutStep] = Field(min_length=1, max_length=100)

class WorkoutRename(BaseModel):
    title: str = Field(min_length=1, max_length=150)

class Finish(BaseModel):
    completed_count: int = Field(ge=0)
    partial: bool = False

# Only the hash of the guest token is stored in MySQL.
def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def guest(authorization: str = Header(default='')):
    if not authorization.startswith('Bearer '):
        raise HTTPException(401, 'Guest token required')
    with db() as c:
        c.execute('SELECT player_id FROM guest_tokens WHERE token_hash=%s', (digest(authorization[7:]),))
        row = c.fetchone()
        if not row:
            raise HTTPException(401, 'Invalid guest token')
        return row['player_id']

@app.post('/guests', status_code=201)
def create_guest():
    token = secrets.token_urlsafe(32)
    with db() as c:
        c.execute("INSERT INTO users (email,password_hash,username,role) VALUES (%s,%s,'Guest','player')", (secrets.token_hex(16)+'@guest.invalid', '!disabled'))
        player = c.lastrowid
        c.execute('INSERT INTO guest_tokens (player_id,token_hash) VALUES (%s,%s)', (player,digest(token)))
    return {'token':token, 'player_id':player}

@app.delete('/guests/current')
def reset_guest(player: int = Depends(guest)):
    # Revoke access; historical database rows are retained, not publicly accessible.
    with db() as c:
        c.execute('DELETE FROM guest_tokens WHERE player_id=%s', (player,))
    return {'message':'Guest access revoked'}

@app.get('/')
def home():
    return {'message':'StickSmart backend is running!'}

@app.get('/health')
def health():
    with db() as c:
        c.execute('SELECT 1 AS ok')
        c.fetchone()
    return {'status':'ok'}

@app.get('/drills')
def drills():
    with db() as c:
        c.execute('SELECT drill_id,name,description,instructions,difficulty_level,recommended_reps,recommended_seconds FROM drills ORDER BY drill_id')
        return c.fetchall()

def owned(c, workout_id, player, lock=False):
    c.execute("SELECT * FROM workouts WHERE workout_id=%s AND player_id=%s AND status<>'archived'"+(' FOR UPDATE' if lock else ''), (workout_id,player))
    row=c.fetchone()
    if not row:
        raise HTTPException(404,'Workout not found')
    return row

def save_steps(c, workout_id, steps):
    for i, step in enumerate(steps,1):
        c.execute('SELECT drill_id FROM drills WHERE drill_id=%s',(step.drill_id,))
        if not c.fetchone():
            raise HTTPException(400,'Unknown drill')
        c.execute("INSERT INTO workout_sets (workout_id,drill_id,sequence_number,target_reps,target_seconds,status) VALUES (%s,%s,%s,%s,%s,'pending')",(workout_id,step.drill_id,i,step.target_reps,step.target_seconds))

@app.post('/workouts',status_code=201)
def create_workout(workout: WorkoutCreate, player: int = Depends(guest)):
    with db() as c:
        c.execute("INSERT INTO workouts (player_id,title,workout_type,status,planned_duration_seconds,visibility) VALUES (%s,%s,'custom','planned',%s,'private')",(player,workout.title,sum(s.target_seconds for s in workout.steps)))
        wid=c.lastrowid
        save_steps(c,wid,workout.steps)
    return {'workout_id':wid,'title':workout.title,'steps_created':len(workout.steps)}

@app.get('/workouts')
def list_workouts(player: int = Depends(guest)):
    with db() as c:
        c.execute("SELECT * FROM workouts WHERE player_id=%s AND status<>'archived' ORDER BY workout_id DESC",(player,))
        return c.fetchall()

@app.get('/workouts/{workout_id}')
def get_workout(workout_id:int, player:int=Depends(guest)):
    with db() as c:
        row=owned(c,workout_id,player)
        c.execute('SELECT s.*,d.name AS drill_name FROM workout_sets s JOIN drills d ON s.drill_id=d.drill_id WHERE s.workout_id=%s ORDER BY s.sequence_number',(workout_id,))
        row['steps']=c.fetchall()
        return row

@app.put('/workouts/{workout_id}')
def update_workout(workout_id:int, workout:WorkoutCreate, player:int=Depends(guest)):
    with db() as c:
        row=owned(c,workout_id,player,True)
        if row['status']!='planned' or row['workout_type']!='custom':
            raise HTTPException(400,'Only planned custom workouts can be edited')
        c.execute('UPDATE workouts SET title=%s,planned_duration_seconds=%s WHERE workout_id=%s',(workout.title,sum(s.target_seconds for s in workout.steps),workout_id))
        c.execute('DELETE FROM workout_sets WHERE workout_id=%s',(workout_id,))
        save_steps(c,workout_id,workout.steps)
    return {'workout_id':workout_id,'steps_updated':len(workout.steps)}

# Only saved custom workouts can be renamed or removed.
def editable_workout(c, workout_id, player):
    row = owned(c, workout_id, player, True)
    if row['workout_type'] != 'custom' or row['status'] != 'planned':
        raise HTTPException(409, 'Only planned custom workouts can be changed')
    return row

@app.patch('/workouts/{workout_id}')
def rename_workout(workout_id: int, workout: WorkoutRename, player: int = Depends(guest)):
    title = workout.title.strip()
    if not title:
        raise HTTPException(400, 'Enter a workout name')
    with db() as c:
        editable_workout(c, workout_id, player)
        c.execute("UPDATE workouts SET title=%s, notes=CASE WHEN notes IS NULL OR notes='' THEN 'sticksmart.saved' WHEN LOCATE('sticksmart.saved',notes)>0 THEN notes ELSE CONCAT(notes, ' | sticksmart.saved') END WHERE workout_id=%s", (title, workout_id))
    return {'workout_id': workout_id, 'title': title}

@app.delete('/workouts/{workout_id}')
def delete_workout(workout_id: int, player: int = Depends(guest)):
    with db() as c:
        editable_workout(c, workout_id, player)
        c.execute("SELECT session_id FROM training_sessions WHERE workout_id=%s AND status IN ('active','paused') LIMIT 1 FOR UPDATE", (workout_id,))
        if c.fetchone():
            raise HTTPException(409, 'Finish the active session before deleting this workout')
        # Archive instead of deleting so past training results stay intact.
        c.execute("UPDATE workouts SET status='archived' WHERE workout_id=%s", (workout_id,))
    return {'workout_id': workout_id, 'message': 'Workout deleted'}

# A session has its own ID so the same workout can be used again.
@app.post('/sessions/{workout_id}/start',status_code=201)
def start_session(workout_id:int, player:int=Depends(guest)):
    with db() as c:
        row=owned(c,workout_id,player,True)
        c.execute('SELECT drill_id,target_seconds FROM workout_sets WHERE workout_id=%s ORDER BY sequence_number',(workout_id,))
        steps=c.fetchall()
        if not steps:
            raise HTTPException(400,'Workout has no drills')
        c.execute("INSERT INTO training_sessions (workout_id,player_id,title,planned_count,status,started_at,active_since) VALUES (%s,%s,%s,%s,'active',UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))",(workout_id,player,row['title'],len(steps)))
        sid=c.lastrowid
        for i,s in enumerate(steps,1):
            c.execute('INSERT INTO session_steps (session_id,sequence_number,drill_id,target_seconds) VALUES (%s,%s,%s,%s)',(sid,i,s['drill_id'],s['target_seconds']))
    return {'session_id':sid,'status':'active'}

def session(c,sid,player,lock=False):
    c.execute('SELECT * FROM training_sessions WHERE session_id=%s AND player_id=%s'+(' FOR UPDATE' if lock else ''),(sid,player))
    row=c.fetchone()
    if not row:
        raise HTTPException(404,'Session not found')
    return row

def transition(sid,player,action,result=None):
    with db() as c:
        row=session(c,sid,player,True)
        status=row['status']
        if action=='pause' and status=='active':
            c.execute("UPDATE training_sessions SET active_us=active_us+TIMESTAMPDIFF(MICROSECOND,active_since,UTC_TIMESTAMP(6)),active_since=NULL,status='paused' WHERE session_id=%s",(sid,))
        elif action=='resume' and status=='paused':
            c.execute("UPDATE training_sessions SET active_since=UTC_TIMESTAMP(6),status='active' WHERE session_id=%s",(sid,))
        elif action in ('finish','abort') and status in ('active','paused'):
            count=result.completed_count if result else 0
            partial=result.partial if result else False
            if count>row['planned_count'] or (partial and count==row['planned_count']):
                raise HTTPException(400,'Invalid completed drill count')
            final='completed' if action=='finish' else 'aborted'
            c.execute('UPDATE training_sessions SET active_us=active_us+COALESCE(TIMESTAMPDIFF(MICROSECOND,active_since,UTC_TIMESTAMP(6)),0),active_since=NULL,completed_at=UTC_TIMESTAMP(6),status=%s,completed_count=%s,partial=%s,ended_early=%s WHERE session_id=%s',(final,count,partial,action=='abort' or count<row['planned_count'],sid))
        elif (action=='finish' and status=='completed') or (action=='abort' and status=='aborted'):
            pass # A repeated save returns the original result.
        else:
            raise HTTPException(409,'Invalid session transition')
        return public_session(session(c,sid,player))

def public_session(row):
    row['active_seconds']=row.pop('active_us')/1000000
    if row['active_since']:
        row['active_seconds']+=max(0,(datetime.now(timezone.utc).replace(tzinfo=None)-row['active_since']).total_seconds())
    end=row['completed_at'] or datetime.now(timezone.utc).replace(tzinfo=None)
    row['wall_seconds']=max(0,(end-row['started_at']).total_seconds())
    row['repetitions']=None
    row['accuracy']=None
    return row

@app.put('/sessions/{sid}/pause')
def pause(sid:int,player:int=Depends(guest)):
    return transition(sid,player,'pause')
@app.put('/sessions/{sid}/resume')
def resume(sid:int,player:int=Depends(guest)):
    return transition(sid,player,'resume')
@app.put('/sessions/{sid}/finish')
def finish(sid:int,result:Finish,player:int=Depends(guest)):
    ended=transition(sid,player,'finish',result)
    tracking.stop(sid) # an ended session needs no camera engine
    return ended
@app.put('/sessions/{sid}/abort')
def abort(sid:int,result:Finish,player:int=Depends(guest)):
    ended=transition(sid,player,'abort',result)
    tracking.stop(sid)
    return ended
@app.get('/sessions/{sid}')
def detail(sid:int,player:int=Depends(guest)):
    with db() as c:
        row=public_session(session(c,sid,player))
        c.execute('SELECT s.*,d.name FROM session_steps s JOIN drills d ON s.drill_id=d.drill_id WHERE session_id=%s ORDER BY sequence_number',(sid,))
        row['steps']=c.fetchall()
        return row
@app.get('/history')
def history(player:int=Depends(guest),limit:int=Query(20,ge=1,le=100),offset:int=Query(0,ge=0)):
    with db() as c:
        c.execute("SELECT * FROM training_sessions WHERE player_id=%s AND status IN ('completed','aborted') ORDER BY completed_at DESC,session_id DESC LIMIT %s OFFSET %s",(player,limit,offset))
        return {'history':[public_session(r) for r in c.fetchall()]}
@app.get('/history/summary')
def summary(period:str='week',player:int=Depends(guest)):
    today=datetime.now(timezone.utc).date()
    if period=='week':
        start=today-timedelta(days=today.weekday()); end=start+timedelta(days=7)
    elif period=='month':
        start=today.replace(day=1); end=(start+timedelta(days=32)).replace(day=1)
    else:
        raise HTTPException(400,'Invalid period')
    with db() as c:
        c.execute("SELECT COUNT(*) AS total_workouts,COALESCE(SUM(active_us),0)/1000000 AS total_seconds,COALESCE(SUM(completed_count),0) AS completed_drills,COALESCE(SUM(ended_early),0) AS early_finishes FROM training_sessions WHERE player_id=%s AND completed_at >= %s AND completed_at < %s",(player,start,end))
        return {'period':period,'timezone':'UTC','start':start,'end_exclusive':end,'summary':c.fetchone()}

# --- Live camera tracking (Kem's vision engine, TT3computervision/) ---
# Optional: without the native build these answer 'unavailable' and the app
# stays in timer-only mode.

@app.get('/tracking/status')
def tracking_status():
    return tracking.status()

@app.post('/sessions/{sid}/tracking',status_code=201)
def start_tracking(sid:int,player:int=Depends(guest),authorization:str=Header(default='')):
    with db() as c:
        if session(c,sid,player)['status'] not in ('active','paused'):
            raise HTTPException(409,'Session is not running')
    try:
        return tracking.start(sid,digest(authorization[7:]))
    except tracking.TrackingUnavailable as exc:
        raise HTTPException(503,str(exc)) from exc
    except tracking.TooManySessions as exc:
        raise HTTPException(503,'Too many sessions are being tracked; try again shortly') from exc

# Frames skip the database: the token is checked against the one that started tracking.
@app.post('/sessions/{sid}/tracking/frame')
async def tracking_frame(sid:int,request:Request,authorization:str=Header(default=''), step:int=Query(0,ge=0,le=100)):
    started_by=tracking.owner(sid)
    if not started_by or not authorization.startswith('Bearer ') or not secrets.compare_digest(started_by,digest(authorization[7:])):
        raise HTTPException(404,'Tracking not started for this session')
    if request.headers.get('content-type','').split(';')[0].strip() not in ('image/jpeg','image/png'):
        raise HTTPException(415,'Send a JPEG or PNG frame')
    if int(request.headers.get('content-length') or 0)>tracking.MAX_FRAME_BYTES:
        raise HTTPException(413,'Frame too large')
    image=await request.body()
    if not image or len(image)>tracking.MAX_FRAME_BYTES:
        raise HTTPException(400 if not image else 413,'Frame missing' if not image else 'Frame too large')
    try:
        drill = await run_in_threadpool(tracking_drill, sid, step, started_by) if step else None
        return await run_in_threadpool(tracking.process,sid,image,drill)
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(404,'Tracking not started for this session') from exc
    except Exception as exc:
        print('Tracking frame failed:',exc)
        raise HTTPException(400,'Frame could not be processed') from exc

@app.delete('/sessions/{sid}/tracking')
def stop_tracking(sid:int,player:int=Depends(guest)):
    with db() as c:
        session(c,sid,player)
    return {'session_id':sid,'totals':tracking.stop(sid)}


def tracking_drill(sid, step, token_hash):
    # Resolve the selected step from the authenticated session, not client targets.
    with db() as c:
        c.execute("SELECT ss.sequence_number, d.name, ss.target_seconds, COALESCE(ws.target_reps,d.recommended_reps) AS target_reps FROM session_steps ss JOIN training_sessions ts ON ts.session_id=ss.session_id JOIN guest_tokens gt ON gt.player_id=ts.player_id JOIN drills d ON d.drill_id=ss.drill_id LEFT JOIN workout_sets ws ON ws.workout_id=ts.workout_id AND ws.sequence_number=ss.sequence_number AND ws.drill_id=ss.drill_id WHERE ss.session_id=%s AND ss.sequence_number=%s AND gt.token_hash=%s AND ts.status='active'", (sid,step,token_hash))
        row=c.fetchone()
    if row and row['name'] in ('Figure Eight Control','Edgework Circuit','Quick Hands Ladder','Head-Up Challenge'):
        row['target_reps'] = row['target_reps'] or None
        return row
    return None
