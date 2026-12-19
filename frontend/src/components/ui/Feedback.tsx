import {forwardRef,type ComponentPropsWithoutRef,type ReactNode} from 'react';
import {t,useLocale} from '../../i18n';
import './feedback.css';

export type FeedbackTone='error'|'warning'|'connection'|'success'|'info';
type Props=Omit<ComponentPropsWithoutRef<'div'>,'children'|'role'|'title'> & {
  tone:FeedbackTone;
  title:string;
  detail:ReactNode;
  actions?:ReactNode;
  /** Use false for repeated inline states; assertive for new blocking outcomes. */
  announce?:'assertive'|'polite'|false;
};

function FeedbackIcon({tone}:{tone:FeedbackTone}){
  return <svg className="feedback-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {tone==='warning'?<><path d="M10.7 4.7 3.1 18.1a1.5 1.5 0 0 0 1.3 2.2h15.2a1.5 1.5 0 0 0 1.3-2.2L13.3 4.7a1.5 1.5 0 0 0-2.6 0Z"/><path d="M12 9v4m0 3.2h.01"/></>
      :tone==='connection'?<><path d="m3 3 18 18M9.5 5.2A14.8 14.8 0 0 1 22 9m-20 0a15 15 0 0 1 3.2-2.3M5 12.1a10.6 10.6 0 0 1 3.3-1.8m5.2-.4a10.4 10.4 0 0 1 5.5 2.2M8.5 15.3a5.6 5.6 0 0 1 4.9-1.1M12 19h.01"/></>
      :<><circle cx="12" cy="12" r="8.75"/>{tone==='success'?<path d="m8.5 12 2.4 2.4 4.6-4.8"/>
        :tone==='info'?<path d="M12 11.5v4m0-7h.01"/>:<path d="M12 8.5v4m0 3h.01"/>}</>}
  </svg>;
}

/** Operation feedback, not field validation. The interactive actions stay outside the live region. */
export const Feedback=forwardRef<HTMLDivElement,Props>(function Feedback({
  tone,title,detail,actions,announce=(tone==='error'||tone==='connection'?'assertive':'polite'),className='',...props
},ref){
  useLocale();
  return <div {...props} ref={ref} className={`feedback feedback--${tone} ${className}`.trim()} data-feedback={tone}>
    <div className="feedback-content" role={announce==='assertive'?'alert':announce==='polite'?'status':undefined} aria-atomic={announce?true:undefined}>
      <p className="feedback-title"><FeedbackIcon tone={tone}/><strong>{t(title)}</strong></p>
      <div className="feedback-detail">{typeof detail==='string'?t(detail):detail}</div>
    </div>
    {actions&&<div className="feedback-actions">{actions}</div>}
  </div>;
});
