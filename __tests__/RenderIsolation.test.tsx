import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { IncidentQueueScreen } from '../src/screens/IncidentQueueScreen';
import { alertFeed } from '../src/services/alertFeed';
import { incidentApi } from '../src/services/incidentApi';
import { useIncidentUiStore } from '../src/store/incidentUiStore';

// How many times each row has rendered, by incident id.
const mockRowRenders: Record<string, number> = {};

// Wrap the real row so every render is counted. If the real row is wrapped
// in React.memo, the wrapper is too, so memo still decides when rows render.
jest.mock('../src/components/IncidentRow', () => {
  const React = require('react');
  const actual = jest.requireActual('../src/components/IncidentRow');
  const realRow = actual.IncidentRow;
  const RealRowFunction = realRow.type ?? realRow; // React.memo keeps the inner component in `.type`
  function CountingRow(props: { incident: { id: string } }) {
    mockRowRenders[props.incident.id] = (mockRowRenders[props.incident.id] ?? 0) + 1;
    return RealRowFunction(props);
  }
  return { IncidentRow: realRow.type ? React.memo(CountingRow) : CountingRow };
});

function resetRowRenders() {
  for (const id of Object.keys(mockRowRenders)) {
    delete mockRowRenders[id];
  }
}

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
  resetRowRenders();
});

afterEach(async () => {
  await cleanup();
  alertFeed.reset();
  incidentApi.reset();
  jest.useRealTimers();
});

describe('row re-renders', () => {
  test('rows do not re-render every second while idle, but the synced label still updates', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);
    expect(screen.getByText(/Synced 0s ago/)).toBeOnTheScreen();
    expect(screen.getByText('On-Call Queue').parent).toHaveTextContent('On-Call QueueSynced 0s ago · 60 shown');
    resetRowRenders();

    // Three ticks of the 1-second clock (the first live alert is only due at 4 seconds).
    await advanceTimers(3000);

    // No row re-rendered, but the "Synced ... ago" label kept counting.
    expect(mockRowRenders).toEqual({});
    expect(screen.queryByText(/Synced 0s ago/)).toBeNull();
  });

  test('tapping Save re-renders only the row that was tapped', async () => {
    await render(<IncidentQueueScreen />);
    await advanceTimers(100);
    resetRowRenders();

    await fireEvent.press(screen.getByTestId('bookmark-button-INC-002'));

    expect(Object.keys(mockRowRenders)).toEqual(['INC-002']);
  });
});