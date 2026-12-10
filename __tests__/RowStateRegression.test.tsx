import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { IncidentQueueScreen } from '../src/screens/IncidentQueueScreen';
import { alertFeed } from '../src/services/alertFeed';
import { incidentApi } from '../src/services/incidentApi';
import { useIncidentUiStore } from '../src/store/incidentUiStore';

async function advanceTimers(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  incidentApi.reset();
  alertFeed.reset();
  useIncidentUiStore.getState().reset();
});

afterEach(async () => {
  await cleanup();
  alertFeed.reset();
  incidentApi.reset();
  jest.useRealTimers();
});

describe('expanded rows and draft notes', () => {
  test('stay with their own incident when the list changes', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);

    await fireEvent.press(screen.getByTestId('expand-button-INC-001'));
    await fireEvent.changeText(screen.getByTestId('note-input-INC-001'), 'db is down');

    // INC-001 is P1, so the P2 filter hides it and INC-002 takes its place in the list.
    await fireEvent.press(screen.getByTestId('severity-filter-P2'));
    expect(screen.queryByTestId('note-input-INC-002')).toBeNull();

    // Back to all incidents: INC-001 is still expanded with its own note.
    await fireEvent.press(screen.getByTestId('severity-filter-ALL'));
    expect(screen.getByTestId('note-input-INC-001')).toHaveDisplayValue('db is down');
  });
});