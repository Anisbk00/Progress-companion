'use client'

import React, { useState } from 'react'
import { ChevronLeft, Sparkles, Minus, Plus, RotateCcw, ArrowRight, Loader2 } from 'lucide-react'
import { goals, diets, durations, cardioTimes, spreadDays, type PlanOptions } from '@/lib/iron-coach/plan-options'

type Props = {
  locale: string
  initial: PlanOptions
  suggested: PlanOptions
  busy: boolean
  error?: string | null
  week: string
  remaining: number
  cancel?: () => void
  previous?: () => void
  submit: (options: PlanOptions) => void
}

export function PlanSetup({ locale, initial, suggested, busy, error, week, remaining, cancel, previous, submit }: Props) {
  const [form, set] = useState(initial)
  const l = (en: string, fr: string, ar: string) => locale === 'fr' ? fr : locale === 'ar' ? ar : en
  const days = form.days
  const goalLabels = [l('Fitness','Forme','لياقة'),l('Strength','Force','قوة'),l('Build muscle','Prise de muscle','بناء العضلات'),l('Fat loss','Perte de graisse','خسارة الدهون'),l('Endurance','Endurance','تحمّل')]
  const dietLabels = [l('Balanced','Équilibré','متوازن'),l('Mediterranean','Méditerranéen','متوسطي'),l('Vegetarian','Végétarien','نباتي'),l('Vegan','Végétalien','نباتي صرف'),l('Pescatarian','Pescétarien','نباتي مع الأسماك')]
  const count = (n: number) => set({...form, days:spreadDays(n)})
  const control = 'grid size-10 place-items-center rounded-full bg-muted disabled:opacity-30 active:scale-95'
  const panel = 'rounded-[22px] border border-border/60 bg-card p-4 shadow-sm'
  const select = 'mt-1.5 w-full rounded-xl bg-muted px-3 py-3 text-sm font-medium text-foreground'
  const min = l('min','min','د')
  const dayName = (day:number, weekday:'short'|'long') => new Intl.DateTimeFormat(locale, {weekday}).format(new Date(2026,0,5+day))
  return (
    <form dir={locale==='ar'?'rtl':'ltr'} className="flex min-h-0 flex-1 flex-col bg-background text-foreground" onSubmit={e=>{ e.preventDefault(); if (!busy && remaining>0) submit(form) }}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <fieldset disabled={busy} className="mx-auto min-w-0 max-w-lg space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="flex items-center gap-1 py-2 text-sm text-muted-foreground" onClick={cancel || previous}>
              <ChevronLeft size={16} className="rtl:rotate-180"/>{cancel ? l('Cancel','Annuler','إلغاء') : l('Previous week','Semaine précédente','الأسبوع السابق')}
            </button>
            <span className="text-xs text-muted-foreground">{week}</span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">{l('Plan your week','Planifie ta semaine','خطّط لأسبوعك')}</h2>
          <button type="button" onClick={()=>set(suggested)} className="flex w-full items-center gap-3 rounded-2xl bg-primary/10 p-3 text-start">
            <Sparkles size={19} className="shrink-0 text-primary"/>
            <span className="flex-1 text-sm font-semibold">{l('Use suggested plan','Utiliser la suggestion','استخدام الاقتراح')}
              <span className="block text-xs font-normal text-muted-foreground">{goalLabels[goals.indexOf(suggested.goal)]} · {suggested.days.length} × {suggested.minutes} {min}</span>
            </span>
            <RotateCcw size={16}/>
          </button>
          <div className={panel}>
            <div className="flex items-center justify-between gap-2">
              <div><p className="text-sm font-semibold">{l('Training days','Jours d’entraînement','أيام التدريب')}</p>
                <p className="text-xs text-muted-foreground">{l('Rest days','Jours de repos','أيام الراحة')} · {7-days.length}</p>
              </div>
              <div className="flex items-center gap-3">
                <button className={control} type="button" disabled={days.length===1} onClick={()=>count(days.length-1)} aria-label={l('Fewer days','Moins de jours','أيام أقل')}><Minus size={16}/></button>
                <strong className="tabular-nums">{days.length}</strong>
                <button className={control} type="button" disabled={days.length===6} onClick={()=>count(days.length+1)} aria-label={l('More days','Plus de jours','أيام أكثر')}><Plus size={16}/></button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1">
              {Array.from({length:7},(_,i)=>{
                const on=days.includes(i)
                return <button key={i} type="button" aria-label={dayName(i,'long')} aria-pressed={on}
                  disabled={on ? days.length===1 : days.length===6}
                  onClick={()=>set({...form,days:on?days.filter(d=>d!==i):[...days,i].sort((a,b)=>a-b)})}
                  className={'min-h-11 rounded-xl text-[11px] font-semibold transition-colors '+(on?'bg-primary text-primary-foreground':'bg-muted text-muted-foreground')}>
                  {locale==='ar'?['ن','ث','ر','خ','ج','س','ح'][i]:dayName(i,'short').replace('.','').slice(0,3)}
                </button>
              })}
            </div>
          </div>
          <div className={panel+' grid grid-cols-2 gap-3 text-xs font-medium'}>
            <div className="col-span-2 grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
              {(['gym','home'] as const).map(place=><button type="button" key={place} aria-pressed={form.place===place}
                onClick={()=>set({...form,place})} className={'min-h-10 rounded-xl px-1 text-sm font-medium '+(form.place===place?'bg-card text-foreground shadow-sm':'text-muted-foreground')}>
                {place==='gym'?l('Gym','Salle','النادي'):l('No equipment','Sans matériel','بدون معدات')}
              </button>)}
            </div>
            <label>{l('Goal','Objectif','الهدف')}<select className={select} value={form.goal} onChange={e=>set({...form,goal:e.target.value as PlanOptions['goal']})}>{goals.map((v,i)=><option key={v} value={v}>{goalLabels[i]}</option>)}</select></label>
            <label>{l('Diet','Alimentation','النظام الغذائي')}<select className={select} value={form.diet} onChange={e=>set({...form,diet:e.target.value as PlanOptions['diet']})}>{diets.map((v,i)=><option key={v} value={v}>{dietLabels[i]}</option>)}</select></label>
            <label>{l('Session length','Durée totale','مدّة الحصة')}<select className={select} value={form.minutes} onChange={e=>{
              const minutes=Number(e.target.value)
              set({...form,minutes,cardio:Math.min(form.cardio,Math.max(...cardioTimes.filter(c=>c<=minutes-20)))})
            }}>{durations.map(v=><option key={v} value={v}>{v} {min}</option>)}</select></label>
            <label>{l('Cardio included','Dont cardio','منها كارديو')}<select className={select} value={form.cardio} onChange={e=>set({...form,cardio:Number(e.target.value)})}>{cardioTimes.filter(c=>c<=form.minutes-20).map(v=><option key={v} value={v}>{v} {min}</option>)}</select></label>
          </div>
        </fieldset>
      </div>
      <div className="border-t border-border bg-card px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
        {error && <p role="alert" className="mb-2 text-center text-sm text-destructive">{error}</p>}
        <p aria-live="polite" className="mb-2 text-center text-xs text-muted-foreground">{days.length} × {form.minutes} {min} · {l('Weekly cardio','Cardio par semaine','كارديو أسبوعي')} {days.length*form.cardio} {min}</p>
        <button type="submit" disabled={busy || remaining<=0} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {busy ? <><Loader2 className="animate-spin" size={18}/>{l('Generating…','Création…','جارٍ الإنشاء…')}</> :
            <>{cancel?l('Replace plan','Remplacer le programme','استبدال الخطة'):l('Generate plan','Créer le programme','إنشاء الخطة')} · {remaining} {l('left','restant(s)','متبقية')} <ArrowRight className="rtl:rotate-180" size={17}/></>}
        </button>
      </div>
    </form>
  )
}
