import {ConfirmDialog,type ConfirmDialogProps} from './ConfirmDialog';
import {dialogTemplates,dialogTitle,type DialogOperation,type DialogEntity} from './operationDialogTemplates';
type Props=Omit<ConfirmDialogProps,'title'|'message'|'confirmLabel'|'cancelLabel'|'variant'>&{
  operation:DialogOperation;entity?:DialogEntity;title?:string;message?:ConfirmDialogProps['message'];
};
/** Modules choose the operation and provide context, not independent button labels or colors. */
export function OperationDialog({operation,entity,title,message,...props}:Props){
  const template=dialogTemplates[operation];
  return <ConfirmDialog {...props}
    title={dialogTitle(operation,entity,title)}
    message={'message' in template?template.message:message??''}
    confirmLabel={template.confirmLabel} cancelLabel={template.cancelLabel}
    variant={template.variant}/>;
}
