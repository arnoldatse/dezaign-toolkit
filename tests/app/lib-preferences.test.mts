// The contracts of what the browser keeps, on their fakes.
import { FakePreferences, FakeTabMemory } from './helpers/front-fakes.mts';
import { preferencesContract } from './helpers/preferences-contract.mts';
import { tabMemoryContract } from './helpers/tab-memory-contract.mts';

preferencesContract('the fake preferences', () => new FakePreferences(), () => Object.assign(new FakePreferences(), { unreadable: true }));
tabMemoryContract('the fake tab memory', () => new FakeTabMemory(), () => Object.assign(new FakeTabMemory(), { unreadable: true }));
