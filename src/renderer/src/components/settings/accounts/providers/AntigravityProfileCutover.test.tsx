// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import type { AntigravityAccountState } from '../../../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import type { ProviderRateLimits } from '../../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { announceAntigravityAccountSwitch } from '@/lib/provider-accounts/antigravity-account-switch-toasts'
import type { AntigravityChatSignInControls } from '../../../provider-accounts/use-antigravity-chat-sign-in'
import { buildAntigravitySwitcherModel } from '../../../status-bar/accounts/AntigravitySwitcherSignedOut'
import { agyAccountView, agyCurrentLabel, agyHeaderLimits } from './antigravity-account-view'
import { AntigravityAgyAccountRows } from './AntigravityAgyAccountRows'

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() })
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const mkAccount = (id: string, email: string, needsReauth?: boolean) => ({
  id,
  email,
  subject: `${id}-sub`,
  authMethod: 'oauth-personal',
  createdAt: 1,
  updatedAt: 2,
  ...(needsReauth ? { needsReauth } : {})
})

const mkLimits = (account: { id: string | null; email: string | null }): ProviderRateLimits => ({
  provider: 'antigravity',
  session: null,
  weekly: { usedPercent: 22, windowMinutes: 10_080, resetsAt: null, resetDescription: null },
  buckets: [
    {
      name: 'Gemini models',
      group: 'Gemini models',
      usedPercent: 22,
      windowMinutes: 10_080,
      resetsAt: null,
      resetDescription: null
    }
  ],
  updatedAt: Date.UTC(2026, 11, 20, 12, 0, 0),
  error: null,
  status: 'ok',
  usageMetadata: { source: 'cli', attemptedSources: ['cli'], account }
})

const mkSignIn = (
  overrides: Partial<AntigravityChatSignInControls> = {}
): AntigravityChatSignInControls =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal test stub for sign-in controls.
  ({
    ownFlow: false,
    pending: false,
    signingIn: false,
    alert: null,
    verification: null,
    targetAccountId: null,
    signInDisabled: false,
    start: vi.fn(),
    addAccount: vi.fn(),
    reauthenticate: vi.fn(),
    ...overrides
  }) as unknown as AntigravityChatSignInControls

describe('Antigravity profile UI cutover', () => {
  it('renders bottom System default row without legacy Save or Not signed in banners', () => {
    const state: AntigravityAccountState = {
      accounts: [mkAccount('acc-1', 'alex@example.com')],
      activeAccountId: null,
      selectedAccountId: null,
      currentAccount: null,
      profileAccounts: true
    }
    const limits = mkLimits({ id: null, email: 'host@example.com' })
    const view = agyAccountView(state, limits)
    expect(agyCurrentLabel(state, view, false, translate)).toBe('System default')
    expect(agyHeaderLimits(state, view, false)).toBe(limits)

    render(
      <TooltipProvider>
        <AntigravityAgyAccountRows
          state={state}
          view={view}
          runtimeLabel="MacBook Pro"
          error={null}
          busy={false}
          windowsHost={false}
          run={vi.fn()}
          signIn={mkSignIn()}
        />
      </TooltipProvider>
    )

    expect(screen.getByText('System default: host@example.com')).toBeTruthy()
    expect(screen.getByText('Use the Antigravity login on MacBook Pro.')).toBeTruthy()
    expect(screen.queryByText('Not signed in')).toBeNull()
    expect(screen.queryByText(/Current agy login/)).toBeNull()
  })

  it('keeps Active badge, hides usage, targets reauthenticate, and shows row-scoped agy < 1.5.16 error', () => {
    const state: AntigravityAccountState = {
      accounts: [
        mkAccount('acc-1', 'alex@example.com', true),
        mkAccount('acc-2', 'sam@example.com', false),
        mkAccount('acc-3', 'taylor@example.com', true)
      ],
      activeAccountId: null,
      selectedAccountId: 'acc-1',
      currentAccount: null,
      profileAccounts: true
    }
    const view = agyAccountView(state, mkLimits({ id: 'acc-1', email: 'alex@example.com' }), [
      {
        accountId: 'acc-1',
        email: 'alex@example.com',
        active: false,
        selected: true,
        needsReauth: true,
        rateLimits: mkLimits({ id: 'acc-1', email: 'alex@example.com' })
      }
    ])
    expect(view.readings.has('acc-1')).toBe(false)
    expect(agyHeaderLimits(state, view, false)).toBeUndefined()

    const reauthenticate = vi.fn()
    const run = vi.fn()
    render(
      <TooltipProvider>
        <AntigravityAgyAccountRows
          state={state}
          view={view}
          runtimeLabel="MacBook Pro"
          error={null}
          busy={false}
          windowsHost={false}
          run={run}
          signIn={mkSignIn({
            reauthenticate,
            targetAccountId: 'acc-1',
            alert: 'Update agy to 1.5.16+ to sign in (found 1.5.14).'
          })}
        />
      </TooltipProvider>
    )

    expect(screen.queryByText(/native account changed/i)).toBeNull()
    expect(screen.queryByText('Needs re-auth')).toBeNull()
    expect(screen.getByText('Update agy to 1.5.16+ to sign in (found 1.5.14).')).toBeTruthy()
    expect(screen.getByText('Sign in again to use this account')).toBeTruthy()
    const signInButtons = screen.getAllByRole('button', { name: 'Sign in again' })
    expect(signInButtons).toHaveLength(2)
    fireEvent.click(signInButtons[0])
    expect(reauthenticate).toHaveBeenCalledWith('acc-1')

    const systemSwitch = screen.getByRole('button', {
      name: /Switch · Antigravity · System default/
    })
    fireEvent.click(systemSwitch)
    expect(run).toHaveBeenCalledWith('Select', null)
  })

  it('renders read-only System default for Windows-to-WSL without Switch or Save', () => {
    const state: AntigravityAccountState = {
      accounts: [],
      activeAccountId: null,
      selectedAccountId: null,
      currentAccount: {
        email: 'wsl@example.com',
        subject: 'wsl',
        authMethod: 'oauth-personal',
        identityKnown: true
      },
      readOnlySystemDefault: true
    }
    render(
      <TooltipProvider>
        <AntigravityAgyAccountRows
          state={state}
          view={agyAccountView(state)}
          runtimeLabel="Ubuntu"
          error={null}
          busy={false}
          windowsHost={false}
          run={vi.fn()}
        />
      </TooltipProvider>
    )

    expect(screen.getByText('System default: wsl@example.com')).toBeTruthy()
    expect(screen.getByText('Use the Antigravity login on Ubuntu.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Switch/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull()
  })

  it('builds switcher rows with System default first, Signed out section, and System default toast', () => {
    const state: AntigravityAccountState = {
      accounts: [
        mkAccount('acc-1', 'alex@example.com', true),
        mkAccount('acc-2', 'sam@example.com', false)
      ],
      activeAccountId: null,
      selectedAccountId: 'acc-1',
      currentAccount: null,
      profileAccounts: true
    }
    const model = buildAntigravitySwitcherModel({
      state,
      streamAccounts: [],
      activeAccountId: null,
      selectedAccountId: 'acc-1',
      liveAccountId: null,
      antigravity: mkLimits({ id: null, email: null }),
      profileMode: true,
      readOnlySystemDefault: false,
      t: translate
    })
    expect(model.connectedRows.map((r) => r.id)).toEqual([null, 'acc-2'])
    expect(model.signedOutRows.map((r) => [r.id, r.active])).toEqual([['acc-1', true]])
    expect(model.activeRow?.needsReauth).toBe(true)
    expect(model.changed).toBe(false)

    const wslModel = buildAntigravitySwitcherModel({
      state: {
        ...state,
        accounts: [],
        selectedAccountId: null,
        profileAccounts: undefined,
        readOnlySystemDefault: true
      },
      streamAccounts: [],
      activeAccountId: null,
      selectedAccountId: null,
      liveAccountId: null,
      antigravity: mkLimits({ id: null, email: null }),
      profileMode: false,
      readOnlySystemDefault: true,
      t: translate
    })
    expect(wslModel.rows).toEqual([])
    expect(wslModel.accountLabel).toBe('System default')

    announceAntigravityAccountSwitch(state, null, true)
    expect(toast.success).toHaveBeenCalledWith('Switched to System default', expect.any(Object))
  })
})
