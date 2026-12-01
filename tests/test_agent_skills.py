import pytest
from gitide_server import agent_skills as skills

def test_project_skills_lifecycle(tmp_path):
    first=tmp_path/'first'; first.mkdir()
    second=tmp_path/'second'; second.mkdir()
    initial=skills.load(first)
    assert initial['skills']==[]
    saved=skills.save(first,skills.SkillUpdate(revision=initial['revision'],skills=[
        skills.Skill(name='design-system',content='Use tokens oficiais.',alwaysApply=True),
        skills.Skill(name='revisar',content='Revise os testes.'),
        skills.Skill(name='outro',content='Não selecionada.')
    ]))
    assert skills.load(first)==saved
    assert skills.load(second)['skills']==[]
    context=skills.selected_context(first,'Agora /revisar o componente')
    assert 'Use tokens oficiais.' in context and 'Revise os testes.' in context
    assert 'Não selecionada.' not in context
    assert 'Revise os testes.' not in skills.selected_context(first,'https://example.com/revisar')
    with pytest.raises(skills.RevisionConflict):
        skills.save(first,skills.SkillUpdate(revision=initial['revision'],skills=[]))
    assert len(skills.load(first)['skills'])==3
    with pytest.raises(ValueError):
        skills.save(first,skills.SkillUpdate(revision=saved['revision'],skills=[skills.Skill(name='revisar',content='a'),skills.Skill(name='revisar',content='b')]))
    removed=skills.save(first,skills.SkillUpdate(revision=saved['revision'],skills=[]))
    assert removed['skills']==[] and not skills.selected_context(first,'/revisar')

@pytest.mark.parametrize('name',['../outside','UPPER','two words','a/other','a--b'])
def test_reject_invalid_skill_names(name):
    with pytest.raises(ValueError):
        skills.Skill(name=name,content='teste')

def test_corrupt_file_is_not_silently_overwritten(tmp_path):
    folder=tmp_path/'.gitide';folder.mkdir()
    path=folder/'skills.json';path.write_text('broken',encoding='utf-8')
    with pytest.raises(ValueError):
        skills.load(tmp_path)
    assert path.read_text()=='broken'


def test_global_scope_override_disabled_and_user_isolation(tmp_path):
    profile=tmp_path/'profile';profile.mkdir()
    first=tmp_path/'first';first.mkdir()
    second=tmp_path/'second';second.mkdir()
    filename=skills.global_filename(1)
    initial=skills.load(profile,filename=filename)
    skills.save(profile,skills.SkillUpdate(revision=initial['revision'],skills=[
        skills.Skill(name='padrao',content='PADRAO GLOBAL',alwaysApply=True,category='Builder'),
        skills.Skill(name='auditar',content='AUDITAR GLOBAL',category='Qualidade'),
        skills.Skill(name='inativo',content='GLOBAL DESATIVADA',enabled=False,alwaysApply=True)
    ]),filename=filename)
    assert skills.load(profile,filename=skills.global_filename(2))['skills']==[]
    assert skills.selected_context(first,'/auditar',profile,2)==''
    assert 'PADRAO GLOBAL' in skills.selected_context(second,'',profile,1)
    assert 'AUDITAR GLOBAL' in skills.selected_context(second,'/auditar',profile,1)
    assert 'GLOBAL DESATIVADA' not in skills.selected_context(second,'/inativo',profile,1)
    skills.save(first,skills.SkillUpdate(revision=skills.load(first)['revision'],skills=[
        skills.Skill(name='padrao',content='PADRAO LOCAL',alwaysApply=True),
        skills.Skill(name='auditar',content='AUDITAR LOCAL',enabled=False,alwaysApply=True),
    ]))
    rows=skills.effective_skills(first,profile,1)
    assert [(r['name'],r['scope']) for r in rows]==[('padrao','project')]
    context=skills.selected_context(first,'/auditar',profile,1)
    assert 'PADRAO LOCAL' in context and 'PADRAO GLOBAL' not in context and 'AUDITAR' not in context
    assert {r['scope'] for r in skills.effective_skills(second,profile,1)}=={'global'}
    assert len(skills.load(profile,filename=filename)['skills'])==3

def test_legacy_defaults_and_category_edit(tmp_path):
    folder=tmp_path/'.gitide';folder.mkdir()
    (folder/'skills.json').write_text('{"version":1,"skills":[{"name":"antiga","content":"preservar","alwaysApply":true,"createdAt":123,"updatedAt":456}]}',encoding='utf-8')
    old=skills.load(tmp_path)
    row=old['skills'][0]
    assert row['category']=='Geral' and row['enabled'] is True and row['createdAt']==123
    row['category']='  Design   System  ';row['enabled']=False
    new=skills.save(tmp_path,skills.SkillUpdate(revision=old['revision'],skills=[skills.Skill(**row)]))
    assert new['skills'][0]['category']=='Design System'
    assert new['skills'][0]['createdAt']==123
    assert skills.selected_context(tmp_path,'/antiga')==''
    assert skills.effective_skills(tmp_path)==[]
    with pytest.raises(skills.RevisionConflict):
        skills.save(tmp_path,skills.SkillUpdate(revision=old['revision'],skills=[]))


def test_parameter_resolution_types_and_legacy(tmp_path):
    draft=skills.Skill(name='integrar',content='Componente {{componente}}; arquitetura {{arquitetura}}; testes {{testes}}; limite {{limite}}; nota {{nota}}.',parameters=[
        skills.SkillParameter(name='componente',required=True),
        skills.SkillParameter(name='arquitetura',type='select',options=['Code','Design'],default='Code'),
        skills.SkillParameter(name='testes',type='boolean',default=True),
        skills.SkillParameter(name='limite',type='number',default=0),
        skills.SkillParameter(name='nota',type='textarea')
    ])
    saved=skills.save(tmp_path,skills.SkillUpdate(revision=skills.load(tmp_path)['revision'],skills=[draft]))
    assert saved['skills'][0]['parameters'][3]['default']==0
    with pytest.raises(skills.ParameterError,match='componente'):
        skills.selected_context(tmp_path,'/integrar')
    values={'integrar':{'componente':'Checkbox {{limite}}','testes':False,'limite':2.5,'nota':'linha 1\nlinha 2'}}
    context=skills.selected_context(tmp_path,'/integrar',skill_values=values)
    assert 'Checkbox {{limite}}' in context and 'arquitetura Code; testes false; limite 2.5' in context
    assert 'linha 1\\nlinha 2' in context
    assert skills.load(tmp_path)==saved
    for bad in [{'componente':'x','arquitetura':'outra'},{'componente':'x','testes':'false'},{'componente':'x','limite':True},{'componente':'x','inexistente':'x'}]:
        with pytest.raises(skills.ParameterError):
            skills.selected_context(tmp_path,'/integrar',skill_values={'integrar':bad})
    with pytest.raises(skills.ParameterError):
        skills.selected_context(tmp_path,'sem comando',skill_values=values)
    assert skills.render_instructions({'name':'legacy','content':'{{template}}','parameters':[]})=='{{template}}'

def test_parameters_permanent_and_definition_validation(tmp_path):
    p=skills.SkillParameter(name='executar',type='boolean',required=True,default=False)
    row=skills.Skill(name='permanente',content='Executar: {{executar}}',alwaysApply=True,parameters=[p])
    skills.save(tmp_path,skills.SkillUpdate(revision=skills.load(tmp_path)['revision'],skills=[row]))
    assert 'Executar: false' in skills.selected_context(tmp_path,'sem comando')
    for params,content in [
        ([p,p],'{{executar}}'),
        ([p],'{{desconhecido}}'),
        ([skills.SkillParameter(name='texto',required=True)],'{{texto}}')
    ]:
        with pytest.raises(ValueError):
            skills.Skill(name='invalida',content=content,alwaysApply=True,parameters=params)
    with pytest.raises(ValueError):
        skills.SkillParameter(name='select',type='select',options=['A'],default='B')
    with pytest.raises(ValueError):
        skills.SkillParameter(name='num',type='number',default=True)

def test_parameter_expansion_bounded():
    row=skills.Skill(name='grande',content='{{x}}'*20,parameters=[skills.SkillParameter(name='x')])
    with pytest.raises(skills.ParameterError,match='32.000'):
        skills.render_instructions(row.model_dump(),{'x':'a'*2000})


def test_contextual_activation_whole_words_accents_and_exclusions(tmp_path):
    automatic=skills.Skill(name='auditar',content='AUDITORIA',activation=skills.Activation(automatic=True,terms=['revisão','design system'],exclusions=['somente documentação'],match='all'))
    always=skills.Skill(name='base',content='BASE',alwaysApply=True)
    manual=skills.Skill(name='manual',content='MANUAL')
    disabled=skills.Skill(name='off',content='OFF',enabled=False,activation=skills.Activation(automatic=True,terms=['revisão']))
    skills.save(tmp_path,skills.SkillUpdate(revision=skills.load(tmp_path)['revision'],skills=[automatic,always,manual,disabled]))
    context,trace=skills.prepare_context(tmp_path,'REVISAO do Design-System')
    assert 'AUDITORIA' in context and 'BASE' in context and 'MANUAL' not in context and 'OFF' not in context
    assert [(s['name'],s['reason']) for s in trace]==[('base','always'),('auditar','automatic')]
    assert trace[1]['matched']==['revisão','design system']
    for prompt in ['revisões do design system','revisão','revisão design system somente documentação','/revisao design system']:
        assert 'AUDITORIA' not in skills.selected_context(tmp_path,prompt)
    context,trace=skills.prepare_context(tmp_path,'/auditar somente documentação /manual /off')
    assert 'AUDITORIA' in context and 'MANUAL' in context and 'OFF' not in context
    assert next(s for s in trace if s['name']=='auditar')['reason']=='manual'


def test_automatic_priority_scope_limits_and_default_parameters(tmp_path):
    global_root=tmp_path/'profile';global_root.mkdir()
    project=tmp_path/'project';project.mkdir()
    def skill(name,priority,**kw):
        return skills.Skill(name=name,content=kw.pop('content',name),activation=skills.Activation(automatic=True,terms=['componente'],priority=priority),**kw)
    filename=skills.global_filename(1)
    skills.save(global_root,skills.SkillUpdate(revision=skills.load(global_root,filename=filename)['revision'],skills=[skill('global',90),skill('override',100)]),filename=filename)
    rows=[skill('local',90,content='LOCAL {{x}}',parameters=[skills.SkillParameter(name='x',required=True,default='Checkbox')]),skill('override',100,enabled=False),*[skill('s'+str(i),i) for i in range(6)]]
    skills.save(project,skills.SkillUpdate(revision=skills.load(project)['revision'],skills=rows))
    context,trace=skills.prepare_context(project,'componente',global_root,1)
    assert [s['name'] for s in trace]==['local','global','s5','s4','s3']
    assert 'LOCAL Checkbox' in context and 'override' not in context
    assert 'global' not in [s['name'] for s in skills.selected_skills(project,'componente',global_root,2)]
    with pytest.raises(skills.ParameterError):
        skills.prepare_context(project,'componente',global_root,1,{'local':{'x':'Other'}})
    context,trace=skills.prepare_context(project,'componente /local /s0',global_root,1,{'local':{'x':'Radio'}})
    assert 'LOCAL Radio' in context and len(trace)==7
    assert next(s for s in trace if s['name']=='local')['reason']=='manual'
    for args in [dict(automatic=True),dict(automatic=True,terms=['!!!']),dict(automatic=True,terms=['x'],priority=101)]:
        with pytest.raises(ValueError):
            skills.Activation(**args)
    with pytest.raises(ValueError):
        skill('required',1,parameters=[skills.SkillParameter(name='x',required=True)])
    with pytest.raises(ValueError):
        skill('both',1,alwaysApply=True)


def test_automatic_context_budget(tmp_path):
    rows=[skills.Skill(name=f'auto-{i}',content='a'*8000,activation=skills.Activation(automatic=True,terms=['test'],priority=i)) for i in range(5)]
    rows.append(skills.Skill(name='manual',content='b'*8000))
    skills.save(tmp_path,skills.SkillUpdate(revision=skills.load(tmp_path)['revision'],skills=rows))
    _,trace=skills.prepare_context(tmp_path,'test /manual')
    assert [s['name'] for s in trace]==['manual','auto-4','auto-3','auto-2']
