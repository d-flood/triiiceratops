/** IIFE entry: registers the plugin factory, activates nothing. */

import { registerBrowserPlugin } from '@triiiceratops/plugin-sdk/register';

import { AvPlugin } from './plugin';

registerBrowserPlugin(AvPlugin);
