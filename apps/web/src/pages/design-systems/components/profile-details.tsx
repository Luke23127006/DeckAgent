import type { DesignProfile } from '@deckagent/host-contracts'
import { Button } from '../../../components/ui/button.tsx'
import { designSystemsText as text } from '../../../text.ts'

function Settings({ values }: { readonly values: object }) {
  return (
    <dl className="m-0 grid gap-1.5">
      {Object.entries(values).map(([name, value]) => (
        <div key={name} className="flex flex-wrap gap-2">
          <dt className="text-(--mut) first-letter:uppercase">{text.settingLabel(name)}</dt>
          <dd className="m-0 break-words">
            {typeof value === 'number' && name !== 'gridColumns' ? text.pixels(value) : String(value)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function ProfileDetails({
  profile,
  onExclude,
  removing,
}: {
  readonly onExclude?: ((id: string) => void) | undefined
  readonly removing?: boolean | undefined
  readonly profile: DesignProfile
}) {
  if (
    !Object.keys(profile.components ?? {}).length &&
    !profile.layouts.length &&
    !Object.keys(profile.tokens).length &&
    !Object.keys(profile.visual).length
  )
    return null
  return (
    <section className="grid gap-2 text-(length:--t-sm)">
      {profile.layouts.length > 0 && <h3 className="m-0 font-semibold">{text.layoutLibrary}</h3>}
      <ol className="m-0 grid list-none gap-2 p-0">
        {profile.layouts.map(({ id, source, ...settings }) => (
          <li key={id} className="grid gap-1 rounded-xl border border-(--line) p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium capitalize">{id.replaceAll('-', ' ')}</span>
              <span className="text-xs text-(--mut)">{text.origins[source]}</span>
            </div>
            <Settings values={settings} />
            {onExclude && (
              <Button variant="ghost" type="button" disabled={removing} onClick={() => onExclude(id)}>
                {text.excludeLayout(id)}
              </Button>
            )}
          </li>
        ))}
      </ol>
      {!!Object.keys(profile.tokens).length && (
        <>
          <h3 className="m-0 font-semibold">{text.style}</h3>
          <Settings values={profile.tokens} />
        </>
      )}
      {!!Object.keys(profile.components ?? {}).length && (
        <>
          <h3 className="m-0 font-semibold">{text.components}</h3>
          {Object.entries(profile.components ?? {}).map(([name, style]) => (
            <div key={name}>
              <span className="font-medium capitalize">{name}</span>
              <Settings values={style} />
            </div>
          ))}
        </>
      )}
      {!!Object.keys(profile.visual).length && (
        <>
          <h3 className="m-0 font-semibold">{text.visual}</h3>
          <Settings values={profile.visual} />
        </>
      )}
    </section>
  )
}
