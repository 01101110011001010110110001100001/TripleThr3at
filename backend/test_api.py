# Run against a development database only; creates guest test records.
import time
import httpx

def test_lifecycle():
    with httpx.Client(base_url='http://127.0.0.1:8000',timeout=15) as c:
        def request(method,path,expected=200,**kwargs):
            r=c.request(method,path,**kwargs)
            assert r.status_code==expected, r.text
            return r.json()
        request('GET','/health')
        token=request('POST','/guests',201)['token']
        h={'Authorization':'Bearer '+token}
        other={'Authorization':'Bearer '+request('POST','/guests',201)['token']}
        drills=request('GET','/drills')
        assert drills, 'Seed drills first'
        payload={'title':'Regression test','steps':[{'drill_id':drills[0]['drill_id'],'target_seconds':30}]}
        wid=request('POST','/workouts',201,headers=h,json=payload)['workout_id']
        request('GET',f'/workouts/{wid}',404,headers=other)
        request('PUT',f'/workouts/{wid}',headers=h,json=payload)
        sid=request('POST',f'/sessions/{wid}/start',201,headers=h)['session_id']
        path=f'/sessions/{sid}'
        request('PUT',path+'/pause',headers=h)
        time.sleep(1.1)
        request('PUT',path+'/resume',headers=h)
        result=request('PUT',path+'/finish',headers=h,json={'completed_count':0})
        assert result['ended_early'] and result['wall_seconds']-result['active_seconds']>=1
        assert request('PUT',path+'/finish',headers=h,json={'completed_count':1})==result
        assert len(request('GET','/history',headers=h)['history'])==1
        assert request('GET','/history/summary',headers=h)['summary']['total_workouts']==1
        request('DELETE','/guests/current',headers=h)
        request('GET','/history',401,headers=h)
        request('DELETE','/guests/current',headers=other)
