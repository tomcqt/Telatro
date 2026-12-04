import { Logger, type ILogObj } from 'tslog';

export const rootLogger = new Logger<ILogObj>({
  name: 'telatro',
  type: 'pretty',
  minLevel: 'INFO',
  pretty: {
    template: '{{shortTime}} {{logLevelName}} [{{section}}]',
    placeholders: {
      shortTime: (meta) => meta.date.toISOString().slice(11, 23),
      section: (meta) => [...(meta.parentNames ?? []), meta.name].join(':'),
    },
    styles: { shortTime: 'blackBright' },
  },
});

export function getLogger(section: string, opts: { minLevel?: string } = {}) {
  return rootLogger.getSubLogger({
    name: section,
    minLevel: 'INFO',
  });
}
