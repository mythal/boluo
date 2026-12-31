import { componentReportToText, type ComponentReportTextLabels } from '@boluo/components/report';
import type { Entity, EntityOf, EvaluatedExprNode, ExprNode, Span } from '@boluo/api';
import type { IntlShape } from 'react-intl';

export interface ExportExpr extends Span {
  type: 'Expr';
  node: EvaluatedExprNode;
  text: string;
  exprText: string;
}

export interface ExportLink extends Span {
  type: 'Link';
  href: string;
  title?: string;
  text: string;
}

export type ExportEntity = (
  | EntityOf<'Text'>
  | EntityOf<'ComponentReport'>
  | ExportLink
  | EntityOf<'Strong'>
  | EntityOf<'Emphasis'>
  | EntityOf<'StrongEmphasis'>
  | EntityOf<'Strike'>
  | EntityOf<'Spoiler'>
  | EntityOf<'Code'>
  | EntityOf<'CodeBlock'>
  | ExportExpr
) & { text: string };

const componentReportLabels = (intl: IntlShape): ComponentReportTextLabels => ({
  counterUpdate: intl.formatMessage({ defaultMessage: 'State update' }),
  componentUpdate: intl.formatMessage({ defaultMessage: 'Component update' }),
  deleted: intl.formatMessage({ defaultMessage: 'Deleted' }),
  unsupportedComponent: intl.formatMessage({ defaultMessage: 'Unsupported component' }),
  preview: intl.formatMessage({ defaultMessage: 'Preview' }),
  empty: intl.formatMessage({ defaultMessage: 'No components.' }),
});

const leadingPresetName = (node: ExprNode): string | null => {
  switch (node.type) {
    case 'CountRoll':
    case 'ScriptRoll':
      return node.name || null;
    case 'SubExpr':
      return node.name || leadingPresetName(node.node);
    case 'Binary':
      return leadingPresetName(node.l);
    case 'Repeat':
      return leadingPresetName(node.node);
    default:
      return null;
  }
};

const rollLabel = (node: ExprNode): string => {
  const name = leadingPresetName(node);
  return name === null ? '🎲' : `${name} 🎲`;
};

export const toSimpleText = (intl: IntlShape, source: string, entities: Entity[]): string => {
  let text = '';
  for (const entity of entities) {
    switch (entity.type) {
      case 'ComponentReport':
        // Next to command text, the report would only repeat which states changed.
        if (text === '') text = componentReportToText(entity, componentReportLabels(intl));
        break;
      case 'Text':
        text += source.slice(entity.start, entity.start + entity.len);
        break;
      case 'Code':
      case 'Strong':
      case 'Emphasis':
      case 'StrongEmphasis':
      case 'Strike':
        text += source.slice(entity.child.start, entity.child.start + entity.child.len);
        break;
      case 'Spoiler':
        text += intl.formatMessage({ defaultMessage: '[Spoiler]' });
        break;
      case 'Link':
        text += '🔗';
        break;
      case 'Expr':
        text += rollLabel(entity.node);
        break;
      default:
        text += '…';
    }
  }
  return text;
};
