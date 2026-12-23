// The composition of the commands that drive a browser (shoot, the anchors check): the design's server on a free port, the
// playwright browser and, for the shoot, the pictures written in the design. Only these commands load playwright.
import { chromium as playwright } from 'playwright-core';
import { CheckAnchorsUseCase, ComputeAnchorUseCase } from '../app/anchors/use-cases.mjs';
import { CheckCommentAnchorsUseCase, ReanchorCommentUseCase } from '../app/comments/use-cases.mjs';
import { ShootUseCase } from '../app/shoot/use-cases.mjs';
import { PlaywrightAnchorBrowser, PlaywrightShotBrowser } from './browser/playwright.mjs';
import { composeServer } from './composition.mjs';
import { FsDesignFiles } from './fs/design-files.mjs';
import { FsScreenshots } from './fs/screenshots.mjs';
import { HttpPreviewServer } from './http/preview-server.mjs';
import { ConsoleOutput } from './system/output.mjs';
import type { BrowserType } from 'playwright-core';
import type { DesignFolders, DesignWiring } from './composition.mjs';

/** The absolute design and toolkit folders, and what a browser command is launched from. */
export interface AnchorsWiring extends DesignFolders {
  environment?: NodeJS.ProcessEnv;
  chromium?: BrowserType;
}

/** The same, and where the command writes. */
export interface ShootWiring extends AnchorsWiring, DesignWiring {}

/** The use cases of `composeAnchors`. */
export interface AnchorUseCases {
  checkAnchors: CheckAnchorsUseCase;
  computeAnchor: ComputeAnchorUseCase;
  checkCommentAnchors: CheckCommentAnchorsUseCase;
  reanchorComment: ReanchorCommentUseCase;
}

export async function composeShoot({ content, toolkit, output = new ConsoleOutput(), environment = process.env, chromium = playwright }: ShootWiring): Promise<ShootUseCase> {
  const { useCases, openAnswer } = await composeServer({ content, toolkit });
  return new ShootUseCase({
    ...useCases,
    files: new FsDesignFiles(content),
    server: new HttpPreviewServer(openAnswer),
    browser: new PlaywrightShotBrowser({ chromium, environment }),
    pictures: new FsScreenshots(content),
    output,
  });
}

export async function composeAnchors({ content, toolkit, environment = process.env, chromium = playwright }: AnchorsWiring): Promise<AnchorUseCases> {
  const { useCases: { listComments, moveCommentAnchor }, openAnswer } = await composeServer({ content, toolkit });
  const ports = { server: new HttpPreviewServer(openAnswer), browser: new PlaywrightAnchorBrowser({ chromium, environment }) };
  const checkAnchors = new CheckAnchorsUseCase(ports);
  const computeAnchor = new ComputeAnchorUseCase(ports);
  return {
    checkAnchors,
    computeAnchor,
    checkCommentAnchors: new CheckCommentAnchorsUseCase({ listComments, checkAnchors }),
    reanchorComment: new ReanchorCommentUseCase({ listComments, computeAnchor, moveCommentAnchor }),
  };
}
