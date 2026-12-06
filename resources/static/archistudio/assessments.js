import {t} from './i18n.js';
import {el,field,control,action,bar,surface} from './library-ui.js';

const assessmentTypes={
  usage:['Unknown','Proposed','Planned','Active','Retiring','Retired'],
  policy:['Unset','Allowed','Restricted','Prohibited','NotApplicable']
};
const verificationResults=['Unverified','Verified','Conflicting','Refuted'];
const status=value=>t('status.'+value);
const typeLabel=axis=>t('space.'+axis);
const options=values=>values.map(v=>[v,status(v)]);
const claimLabel=claim=>[typeLabel(claim.axis),status(claim.value),claim.scope,claim.asOf].filter(Boolean).join(' · ');

function sourceLink(source,navigate){
  if(navigate && /^archisirius:\/\//i.test(source))return action(source,()=>navigate(source));
  if(/^https?:\/\//i.test(source))return el('a',source,{href:source,target:'_blank',rel:'noopener noreferrer'});
  return document.createTextNode(source);
}

export function assessments(records,save,navigate){
  let history=records?.history??[];
  const section=el('details',null,{class:'assessments'});
  const current=el('div',null,{class:'assessment-current'});
  const table=el('table'),body=table.createTBody();
  table.createCaption().textContent=t('assessment.journal');
  const header=table.createTHead().insertRow();
  for(const key of ['assessment.date','assessment.subject','assessment.entry'])header.append(el('th',t(key),{scope:'col'}));
  const visibility=control(t('space.visibility'),records?.visibility??'Visible',['Visible','Archived'].map(k=>[k,status(k)]));
  visibility.onchange=()=>save({visibility:visibility.value,history});
  function record(claim){
    const {dialog,heading,body}=surface(t(claim?'assessment.add.verification':'assessment.add'));
    dialog.classList.add('assessment-dialog');
    dialog.setAttribute('aria-label',heading.textContent);
    const type=control(t('assessment.type'),'usage',Object.keys(assessmentTypes).map(k=>[k,typeLabel(k)]));
    const valueLabel=t(claim?'assessment.result':'value');
    const value=control(valueLabel,'',[]);
    function setValues(){value.replaceChildren(...options(claim?verificationResults:assessmentTypes[type.value]).map(([k,v])=>el('option',v,{value:k})))}
    setValues();type.onchange=setValues;
    const scope=control(t('space.scope'),claim?.scope??'');
    const scopes=el('datalist',null,{id:'scopes-'+crypto.randomUUID()});
    for(const name of new Set(history.map(a=>a.scope).filter(Boolean)))scopes.append(el('option',null,{value:name}));
    scope.setAttribute('list',scopes.id);
    const reason=control(t('space.reason'),''),source=control(t('space.source'),'');
    const dateLabel=t(claim?'assessment.checked.on':'space.date');
    const date=control(dateLabel,new Date().toISOString().slice(0,10));date.type='date';date.required=true;
    if(claim)body.append(el('strong',claimLabel(claim)));
    else body.append(field(t('assessment.type'),type));
    body.append(field(valueLabel,value));
    if(!claim)body.append(field(t('space.scope'),scope),scopes);
    body.append(field(t('space.source'),source),field(t('space.reason'),reason),field(dateLabel,date),
      action(t(claim?'assessment.save.verification':'space.record'),()=>{
        if(!date.reportValidity())return;
        const next=[...history,{id:crypto.randomUUID(),axis:claim?'evidence':type.value,value:value.value,claimId:claim?.id??null,
          scope:scope.value.trim(),reason:reason.value.trim(),source:source.value.trim(),asOf:date.value}];
        save({visibility:visibility.value,history:next});history=next;render();dialog.close();
      }));
    (claim?value:type).focus();
  }

  function render(){
    const claims=new Map(),latest=new Map(),checks=new Map();
    for(const entry of history){
      if(Object.hasOwn(assessmentTypes,entry.axis)){
        claims.set(entry.id,entry);latest.set(JSON.stringify([entry.scope,entry.axis]),entry);
      }else if(entry.axis==='evidence'&&entry.claimId)checks.set(entry.claimId,entry);
    }
    current.replaceChildren();
    for(const claim of latest.values()){
      const row=el('div'),check=checks.get(claim.id);
      row.append(el('strong',typeLabel(claim.axis)),el('span',status(claim.value)));
      if(claim.scope)row.append(el('small',claim.scope));
      if(check)row.append(el('small',t('assessment.result')+' · '+status(check.value)));
      current.append(row);
    }
    body.replaceChildren();
    if(!history.length){
      body.insertRow().append(el('td',t('assessment.empty'),{colspan:3}));
    }
    for(const entry of [...history].reverse()){
      const isCheck=entry.axis==='evidence',claim=isCheck?claims.get(entry.claimId):entry;
      const row=body.insertRow();row.insertCell().append(el('time',entry.asOf,{datetime:entry.asOf}));
      const subject=row.insertCell();
      subject.append(el('strong',claim?typeLabel(claim.axis):t('space.whole.node')));
      if(claim)subject.append(el('span',status(claim.value)));
      if(entry.scope)subject.append(el('small',entry.scope));
      if(isCheck&&claim)subject.append(el('small',claim.asOf));
      const event=row.insertCell();
      event.append(el('span',isCheck?status(entry.value):t('assessment.recorded')));
      if(entry.reason||entry.source){
        const details=el('details');details.append(el('summary',t('assessment.basis')));
        if(entry.reason)details.append(el('p',entry.reason));
        if(entry.source)details.append(sourceLink(entry.source,navigate));
        event.append(details);
      }
      if(!isCheck)event.append(action(t('assessment.add.verification'),()=>record(entry)));
    }
  }
  render();
  section.append(el('summary',t('space.assessments')),current,bar(action(t('assessment.add'),()=>record())),table);
  const fragment=document.createDocumentFragment(),visible=field(t('space.visibility'),visibility);
  visible.className='form-field';fragment.append(section,visible);return fragment;
}
