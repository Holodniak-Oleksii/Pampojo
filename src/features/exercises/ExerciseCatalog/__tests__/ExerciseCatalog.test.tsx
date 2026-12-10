import { onlineManager } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExerciseListResponse } from '@/shared/schemas/exercise';
import { fetchGym } from '@/api/gym';
import { getExerciseListItemMock, getGymMock } from '@/test/mocks';
import { openLocalDb } from '@/services/local-db';
import { localExercise } from '@/test/local-data';
import { resetLocalDbs } from '@/test/local-session';
import { render, TEST_USER_ID } from '@/test/render';
import { ExerciseCatalog } from '../ExerciseCatalog';

vi.mock('next/navigation', () => ({ useSearchParams: vi.fn() }));
vi.mock('@/api/gym', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  const fetchGym = vi.fn();
  return {
    fetchGym,
    useGymQuery: () => useQuery({ queryKey: ['gym', 'me'], queryFn: fetchGym }),
  };
});

let replace: ReturnType<typeof vi.fn<History['replaceState']>>;
const fetchMock = vi.fn<typeof fetch>();
let observerCallback: IntersectionObserverCallback | undefined;

// next/link uses IntersectionObserver for prefetching too; only the catalog's sentinel is captured.
class ObserverStub {
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    if (options?.rootMargin === '400px') observerCallback = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const item = (id: number, override: Parameters<typeof getExerciseListItemMock>[0] = {}) =>
  getExerciseListItemMock({
    id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    name: `Exercise ${id}`,
    ...override,
  });

const page = (items: ExerciseListResponse['items'], nextCursor: string | null = null) =>
  Response.json({ items, nextCursor } satisfies ExerciseListResponse);

function respond(handler: (url: URL) => Response | Promise<Response>) {
  fetchMock.mockImplementation(async (input) =>
    handler(new URL(String(input), 'http://localhost')),
  );
}

function withUrl(search: string) {
  vi.mocked(useSearchParams).mockReturnValue(
    new URLSearchParams(search) as unknown as ReturnType<typeof useSearchParams>,
  );
}

const requestedUrls = () =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input), 'http://localhost'));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('IntersectionObserver', ObserverStub);
  replace = vi.fn<History['replaceState']>();
  vi.spyOn(window.history, 'replaceState').mockImplementation(replace);
  withUrl('');
  observerCallback = undefined;
  onlineManager.setOnline(true);
  vi.mocked(fetchGym).mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe('ExerciseCatalog', () => {
  it('shows a skeleton while the first page loads', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('searchbox', { name: 'Search exercises' })).toBeVisible();
    await expect.element(screen.getByTestId('exercise-catalog-skeleton')).toBeInTheDocument();
  });

  it('renders section headings before the first item of each section and requests 30', async () => {
    respond(() =>
      page([
        item(1, { name: 'Bench Press', section: 'chest' }),
        item(2, { name: 'Dumbbell Fly', section: 'chest' }),
        item(3, { name: 'Overhead Press', section: 'shoulders', primaryMuscles: ['shoulders'] }),
      ]),
    );
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('link', { name: /Bench Press/ })).toBeVisible();
    const headings = screen.getByRole('heading', { level: 2 });
    await expect.element(headings.first()).toHaveTextContent('Chest');
    await expect.element(headings.last()).toHaveTextContent('Shoulders');
    expect(headings.elements()).toHaveLength(2);
    expect(requestedUrls()[0]?.searchParams.get('limit')).toBe('30');
  });

  it('shows no headings in search mode', async () => {
    withUrl('q=press');
    respond(() => page([item(1, { name: 'Bench Press', section: null })]));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('link', { name: /Bench Press/ })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2 }).elements()).toHaveLength(0);
    await expect.element(screen.getByRole('searchbox')).toHaveValue('press');
  });

  it('restores chips and equipment from repeated URL params and sends them to the API', async () => {
    withUrl('muscle=triceps&muscle=chest&equipment=barbell&muscle=wings');
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);

    await expect
      .element(screen.getByRole('button', { name: 'Chest' }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('button', { name: 'Triceps' }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('button', { name: 'Shoulders' }))
      .toHaveAttribute('aria-pressed', 'false');
    await expect.element(screen.getByRole('checkbox', { name: 'Barbell' })).toBeChecked();
    await expect.element(screen.getByRole('button', { name: 'Filters (3)' })).toBeInTheDocument();

    const params = requestedUrls()[0]?.searchParams;
    expect(params?.getAll('muscle')).toEqual(['chest', 'triceps']);
    expect(params?.getAll('equipment')).toEqual(['barbell']);
  });

  it('puts chip, equipment and search changes into the URL', async () => {
    withUrl('muscle=chest');
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);

    await screen.getByRole('button', { name: 'Triceps' }).click();
    expect(replace).toHaveBeenLastCalledWith(
      null,
      '',
      '/library/exercises?muscle=chest&muscle=triceps',
    );

    await screen.getByRole('button', { name: 'Chest' }).click();
    expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises');

    await screen.getByRole('checkbox', { name: 'Dumbbell' }).click();
    expect(replace).toHaveBeenLastCalledWith(
      null,
      '',
      '/library/exercises?muscle=chest&equipment=dumbbell',
    );

    await screen.getByRole('searchbox', { name: 'Search exercises' }).fill('bench');
    await vi.waitFor(() =>
      expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises?q=bench&muscle=chest'),
    );
  });

  it('shows the empty state with Clear filters when nothing matches', async () => {
    withUrl('q=zzz&muscle=neck');
    respond(() => page([]));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('heading', { name: 'No exercises found' })).toBeVisible();
    await screen.getByRole('button', { name: 'Clear filters' }).click();
    expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises');
  });

  it('shows an error with Retry that refetches', async () => {
    respond(() => Response.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 }));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByText("Couldn't load exercises.")).toBeVisible();
    respond(() => page([item(1, { name: 'Bench Press' })]));
    await screen.getByRole('button', { name: 'Retry' }).click();
    await expect.element(screen.getByRole('link', { name: /Bench Press/ })).toBeVisible();
  });

  it('shows the offline notice when a request fails on the network', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const screen = await render(<ExerciseCatalog />);

    await expect
      .element(screen.getByText("You're offline. Connect to the internet to load exercises."))
      .toBeVisible();
  });

  it('keeps the list on screen when the connection drops and filters change', async () => {
    respond(() => page([item(1, { name: 'Bench Press' })]));
    const screen = await render(<ExerciseCatalog />);
    await expect.element(screen.getByRole('link', { name: /Bench Press/ })).toBeVisible();

    onlineManager.setOnline(false);
    withUrl('muscle=chest');
    screen.rerender(<ExerciseCatalog />);

    await expect
      .element(screen.getByText("You're offline. Connect to the internet to load exercises."))
      .toBeVisible();
    await expect.element(screen.getByRole('link', { name: /Bench Press/ })).toBeVisible();
  });

  it('loads the next page with Show more and hides it at the end', async () => {
    respond((url) =>
      url.searchParams.get('cursor')
        ? page([item(31, { name: 'Last One' })])
        : page([item(1, { name: 'First One' })], 'next-cursor'),
    );
    const screen = await render(<ExerciseCatalog />);

    await screen.getByRole('button', { name: 'Show more' }).click();

    await expect.element(screen.getByRole('link', { name: /Last One/ })).toBeVisible();
    await expect.element(screen.getByRole('link', { name: /First One/ })).toBeVisible();
    expect(requestedUrls()[1]?.searchParams.get('cursor')).toBe('next-cursor');
    await expect.element(screen.getByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('loads the next page when the sentinel scrolls into view', async () => {
    respond((url) =>
      url.searchParams.get('cursor')
        ? page([item(31, { name: 'Scrolled In' })])
        : page([item(1)], 'next-cursor'),
    );
    const screen = await render(<ExerciseCatalog />);
    await expect.element(screen.getByRole('button', { name: 'Show more' })).toBeVisible();

    observerCallback?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );

    await expect.element(screen.getByRole('link', { name: /Scrolled In/ })).toBeVisible();
  });

  it('toggles the Mine chip into the URL and the API request (AC1)', async () => {
    withUrl('mine=1');
    respond(() => page([item(1, { isOwn: true })]));
    const screen = await render(<ExerciseCatalog />);

    await expect
      .element(screen.getByRole('button', { name: 'Mine', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    expect(requestedUrls()[0]?.searchParams.get('mine')).toBe('1');

    await screen.getByRole('button', { name: 'Mine', exact: true }).click();
    expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises');
  });

  it('shows the Mine empty state with a create link', async () => {
    withUrl('mine=1');
    respond(() => page([]));
    const screen = await render(<ExerciseCatalog />);

    await expect
      .element(screen.getByRole('heading', { name: 'No exercises of your own yet' }))
      .toBeVisible();
    await expect
      .element(screen.getByRole('link', { name: 'Create exercise' }).last())
      .toHaveAttribute('href', '/library/exercises/new');
  });

  it('toggles the Community chip into the request, and it turns Mine off (spec 30 AC1)', async () => {
    withUrl('mine=1');
    respond(() => page([item(1, { isOwn: true })]));
    const screen = await render(<ExerciseCatalog />);

    await screen.getByRole('button', { name: 'Community', exact: true }).click();
    expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises?community=1');
  });

  it('sends community=1 and shows the Community empty state (spec 30)', async () => {
    withUrl('community=1');
    respond(() => page([]));
    const screen = await render(<ExerciseCatalog />);

    await expect
      .element(screen.getByRole('button', { name: 'Community', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('heading', { name: 'No community exercises yet' }))
      .toBeVisible();
    await expect
      .element(screen.getByText('Exercises that other people publish will appear here.'))
      .toBeVisible();
    expect(requestedUrls()[0]?.searchParams.get('community')).toBe('1');
  });

  it('blocks Create exercise offline (spec 17 AC4)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);

    await expect
      .element(screen.getByRole('link', { name: 'Create exercise. Needs internet' }).first())
      .toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByRole('link', { name: 'Create exercise', exact: true }).elements(),
    ).toHaveLength(0);
  });

  it('keeps the Mine chip outside the Muscles group', async () => {
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('button', { name: 'Mine', exact: true })).toBeVisible();
    expect(
      screen
        .getByRole('group', { name: 'Muscles' })
        .getByRole('button', { name: 'Mine', exact: true })
        .elements(),
    ).toHaveLength(0);
  });

  it('hides the gym chip until a gym is saved', async () => {
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('link', { name: /Exercise 1/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Available in my gym' }).elements()).toHaveLength(0);
  });

  it('shows the gym chip after Mine and Community and puts it into the URL and the API request', async () => {
    vi.mocked(fetchGym).mockResolvedValue(getGymMock());
    withUrl('gym=1&mine=1&equipment=dumbbell');
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);
    const chip = screen.getByRole('button', { name: 'Available in my gym' });

    await expect.element(chip).toHaveAttribute('aria-pressed', 'true');
    const buttons = screen
      .getByRole('button')
      .elements()
      .map((node) => node.textContent);
    expect(buttons.indexOf('Community')).toBe(buttons.indexOf('Mine') + 1);
    expect(buttons.indexOf('Available in my gym')).toBe(buttons.indexOf('Community') + 1);
    const request = requestedUrls()[0];
    expect(request?.searchParams.get('gym')).toBe('1');
    expect(request?.searchParams.get('mine')).toBe('1');
    expect(request?.searchParams.getAll('equipment')).toEqual(['dumbbell']);

    await chip.click();
    expect(replace).toHaveBeenLastCalledWith(
      null,
      '',
      '/library/exercises?equipment=dumbbell&mine=1',
    );
  });

  it('turns the gym chip on from a fresh visit', async () => {
    vi.mocked(fetchGym).mockResolvedValue(getGymMock());
    respond(() => page([item(1)]));
    const screen = await render(<ExerciseCatalog />);
    const chip = screen.getByRole('button', { name: 'Available in my gym' });

    await expect.element(chip).toHaveAttribute('aria-pressed', 'false');
    await chip.click();
    expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises?gym=1');
  });

  it('turns the gym chip off with Clear filters when nothing is left', async () => {
    vi.mocked(fetchGym).mockResolvedValue(getGymMock());
    withUrl('gym=1');
    respond(() => page([]));
    const screen = await render(<ExerciseCatalog />);

    await expect.element(screen.getByRole('heading', { name: 'No exercises found' })).toBeVisible();
    await screen.getByRole('button', { name: 'Clear filters' }).click();
    expect(replace).toHaveBeenLastCalledWith(null, '', '/library/exercises');
  });

  it('marks muscle chips and section headings with their family diamond', async () => {
    respond(() => page([item(1, { section: 'chest' })]));
    const screen = await render(<ExerciseCatalog />);

    const heading = screen.getByRole('heading', { level: 2, name: 'Chest' });
    await expect.element(heading).toBeVisible();
    expect(heading.element().querySelector('[data-family="chest"]')).not.toBeNull();
    const chip = screen
      .getByRole('group', { name: 'Muscles' })
      .getByRole('button', { name: 'Lats' });
    expect(chip.element().querySelector('[data-family="back"]')).not.toBeNull();
    const mine = screen.getByRole('button', { name: 'Mine', exact: true });
    expect(mine.element().querySelector('[data-family]')).toBeNull();
  });

  it('offline lists and searches only the device exercises, with the hint and the empty state (AC11)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    onlineManager.setOnline(false);
    await openLocalDb(TEST_USER_ID).exercises.bulkPut([
      localExercise('Bench Press'),
      localExercise('Overhead Press', { primaryMuscles: ['shoulders'] }),
    ]);
    const screen = await render(<ExerciseCatalog />, { localDb: true });

    await expect.element(screen.getByRole('link', { name: /Bench Press/ })).toBeVisible();
    await expect.element(screen.getByRole('link', { name: /Overhead Press/ })).toBeVisible();
    await expect
      .element(
        // The narrow test viewport shows the hint under the search, the first of the two.
        screen.getByText(/Offline, there are 2 exercises from your workouts and history/).first(),
      )
      .toBeVisible();
    await expect
      .element(screen.getByRole('searchbox', { name: 'Search exercises' }))
      .toHaveAttribute('placeholder', 'Search saved exercises');
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/exercises'),
      expect.anything(),
    );

    withUrl('q=deadlift');
    screen.rerender(<ExerciseCatalog />);
    await expect
      .element(screen.getByRole('heading', { name: 'No saved exercise matches' }))
      .toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Clear search' })).toBeVisible();
    await resetLocalDbs();
  });
});
