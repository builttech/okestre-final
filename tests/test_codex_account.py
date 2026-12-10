import os
import pytest
from gitide_server.ai import codex, codex_account as auth

class Wire:
    def __init__(self, shared):
        self.shared=shared
        self.calls=[]
        self.closed=False
        self.result=None
    def request(self, method, params=None):
        self.calls.append((method,params))
        if method=='account/read': return {'account':self.shared.get('account')}
        if method=='account/login/start':
            assert params=={'type':'chatgpt'}
            return {'type':'chatgpt','loginId':'one','authUrl':self.shared.get('url','https://auth.openai.com/oauth/authorize?state=example')}
        if method=='account/rateLimits/read': return self.shared.get('limits',{})
        if method=='account/logout': self.shared['account']=None
        return {}
    def completed(self, login_id):
        assert login_id=='one'
        return self.result
    def close(self): self.closed=True

@pytest.fixture
def service(monkeypatch):
    monkeypatch.setattr(auth,'executable',lambda:'codex')
    shared={}
    wires=[]
    opened=[]
    clock=[0]
    def factory():
        wire=Wire(shared)
        wires.append(wire)
        return wire
    account=auth.CodexAccount(factory,opened.append,lambda:clock[0])
    yield account,shared,wires,opened,clock
    account.close()

def test_login_lifecycle_and_no_token_exposure(service):
    account,shared,wires,opened,_=service
    assert account.status()=={'status':'disconnected'}
    assert wires[-1].closed
    assert account.connect()=={'status':'pending'}
    login=wires[-1]
    assert account.connect()=={'status':'pending'}
    assert len(opened)==1
    assert account.status()=={'status':'pending'}
    account.reopen()
    assert len(opened)==2
    shared['account']={'type':'chatgpt','email':'client@example.invalid','planType':'plus','accessToken':'secret'}
    login.result=True
    assert account.status()=={'status':'connected','email':'client@example.invalid','plan':'plus'}
    assert login.closed
    assert account.disconnect()=={'status':'disconnected'}
    assert wires[-1].closed
    assert ('account/logout',None) in wires[-1].calls

def test_cancel_timeout_and_failed_login(service):
    account,shared,wires,_,clock=service
    account.connect()
    login=wires[-1]
    assert account.cancel()=={'status':'disconnected'}
    assert ('account/login/cancel',{'loginId':'one'}) in login.calls
    assert login.closed
    account.connect()
    login=wires[-1]
    clock[0]+=auth.LOGIN_TIMEOUT+1
    assert account.status()['status']=='failed'
    assert login.closed
    account.connect()
    login=wires[-1]
    login.result=False
    assert account.status()['status']=='failed'
    assert login.closed

def test_non_chatgpt_not_connected_and_bad_url(service):
    account,shared,wires,opened,_=service
    shared['account']={'type':'apiKey','key':'secret'}
    assert account.status()['status']=='different_auth'
    shared['url']='https://auth.openai.com.evil.invalid/login'
    assert account.connect()['status']=='error'
    assert not opened
    assert wires[-1].closed

@pytest.mark.parametrize('url',['http://auth.openai.com/login','https://auth.openai.com@evil.invalid/','javascript:alert(1)','https://auth.openai.com:8443/login'])
def test_reject_untrusted_auth_url(url):
    with pytest.raises(ValueError):auth.official_url(url)

def test_isolated_codex_environment(monkeypatch,tmp_path):
    monkeypatch.setenv('CODEX_HOME','other-cli')
    monkeypatch.setenv('OKESTRE_CODEX_HOME',str(tmp_path))
    for key in ('OPENAI_API_KEY','CODEX_API_KEY','CODEX_ACCESS_TOKEN'):
        monkeypatch.setenv(key,'sentinel')
    env=codex.codex_environment()
    assert env['CODEX_HOME']==str(tmp_path)
    assert os.environ['CODEX_HOME']=='other-cli'
    assert all(key not in env for key in ('OPENAI_API_KEY','CODEX_API_KEY','CODEX_ACCESS_TOKEN'))
    assert os.environ['OPENAI_API_KEY']=='sentinel'


def test_limits_are_read_only_and_sanitized(service):
    account,shared,wires,_,_=service
    shared['account']={'type':'chatgpt','planType':'plus','accessToken':'secret'}
    shared['limits']={'rateLimits':{'primary':{'usedPercent':10}},'rateLimitsByLimitId':{'codex':{'primary':{'usedPercent':100,'resetsAt':1900000000,'private':'secret'},'credits':{'hasCredits':False,'unlimited':False,'balance':'private'}}}}
    result=account.limits()
    assert result['status']=='connected'
    assert result['rate_limits']=={'primary':{'usedPercent':100,'resetsAt':1900000000}}
    assert result['credits']=={'hasCredits':False,'unlimited':False}
    assert 'secret' not in str(result) and 'private' not in str(result)
    assert wires[-1].calls==[('account/read',{'refreshToken':False}),('account/rateLimits/read',None)]
    assert wires[-1].closed

def test_limits_without_connected_account(service):
    account,_,wires,_,_=service
    assert account.limits()=={'status':'disconnected'}
    assert wires[-1].calls==[('account/read',{'refreshToken':False})]
    assert wires[-1].closed
