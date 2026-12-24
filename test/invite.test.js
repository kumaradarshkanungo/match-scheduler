import { describe, it, expect } from 'vitest'
import { buildInviteMessage, buildSquadMessage, longDateOrdinal, inviteFormatLabel } from '../src/lib/invite.js'

describe('invite message', () => {
  const team = { name: 'Ultimate Warriors' }
  const tournament = {
    name: 'PSG Whitefield T30 season-3',
    overs: 30, ball: 'white',
    groundName: 'PSG Whitefield',
    locationUrl: 'https://maps.app.goo.gl/abc',
    matchFee: '7800',
  }
  const match = {
    date: '2027-01-02', startTime: '07:15',
    opponent: 'Icarus XI', venue: 'PSG Whitefield',
  }

  it('formats the date with weekday + ordinal', () => {
    expect(longDateOrdinal('2027-01-02')).toBe('Saturday, 02nd January')
  })
  it('labels the format — tournament drives overs + ball; tennis team → T20 tennis', () => {
    // No tournament, leather: the match's own overs/ball.
    expect(inviteFormatLabel({ overs: 30, ball: 'white' })).toBe('T30 White Ball')
    // Tennis team → always T20 tennis ball.
    expect(inviteFormatLabel({}, { ballType: 'tennis' })).toBe('T20 Tennis Ball')
    // Linked tournament decides (T20 red), ignoring the match's own values.
    expect(inviteFormatLabel({ overs: 30, ball: 'white' }, { ballType: 'leather' }, { overs: 20, ball: 'red' })).toBe('T20 Red Ball')
  })
  it('builds the full invite with tournament details', () => {
    const msg = buildInviteMessage(match, team, tournament)
    expect(msg).toContain('*PSG Whitefield Tournament League Match*')
    expect(msg).toContain('Date: *Saturday, 02nd January*')
    expect(msg).toContain('Time: *7:15 AM*')
    expect(msg).toContain('Format: *T30 White Ball*')
    expect(msg).toContain('Dress Code: *Color Jersey*')
    expect(msg).toContain('Match fee: *₹7800/-*')
    expect(msg).toContain('Opponent: *Icarus XI*')
    expect(msg).toContain('Venue: *PSG Whitefield*')
    expect(msg).toContain('Location: https://maps.app.goo.gl/abc')
    expect(msg).toContain('Please confirm your availability')
  })
  it('omits fee + location when the tournament has none', () => {
    const msg = buildInviteMessage(match, team, { name: 'X', overs: 30, ball: 'white' })
    expect(msg).not.toContain('Match fee')
    expect(msg).not.toContain('Location:')
    expect(msg).toContain('Dress Code: *Color Jersey*') // white ball → Color Jersey
  })

  it('derives dress code White Jersey for a red-ball tournament', () => {
    const msg = buildInviteMessage(match, team, { name: 'Red Cup', overs: 20, ball: 'red' })
    expect(msg).toContain('Format: *T20 Red Ball*')
    expect(msg).toContain('Dress Code: *White Jersey*')
  })

  it('builds a squad message listing players (with (T) for tentative)', () => {
    const players = [
      { name: 'Adarsh Kanungo', tentative: false },
      { name: 'Vikram Singh', tentative: true },
    ]
    const msg = buildSquadMessage(match, team, tournament, players)
    // Same header as the invite…
    expect(msg).toContain('Format: *T30 White Ball*')
    expect(msg).toContain('Opponent: *Icarus XI*')
    // …but a squad list instead of the confirm line.
    expect(msg).not.toContain('Playing Squad')
    expect(msg).toContain('1. Adarsh Kanungo')
    expect(msg).toContain('2. Vikram Singh (T)')
    expect(msg).not.toContain('Please confirm your availability')
  })
})
