// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { withPluginApi } from "discourse/lib/plugin-api";
import { iconElement } from "discourse/lib/icon-library";
import { i18n } from "discourse-i18n";
import ArtefactPicker from "../components/artefact-picker";
import WideArtefact from "../components/wide-artefact";
import { decorateArtefacts } from "../lib/viewer";

export default {
  name: "open-ehr-artefact",

  initialize(container) {
    const parserModule = () => import(settings.theme_uploads_local.ehrtslib_core);
    const mapModule = () => import(settings.theme_uploads_local.markmap);
    const loadingPolicy = {
      autoLoad: settings.auto_load_artefacts,
      allowAutoLoadPerEmbed: settings.allow_auto_load_per_embed,
    };
    withPluginApi((api) => {
      api.addComposerToolbarPopupMenuOption({
        label: themePrefix("toolbar"),
        icon: "file",
        action(toolbarEvent) {
          container.lookup("service:modal").show(ArtefactPicker, { model: { toolbarEvent, loadingPolicy } });
        },
      });
      api.decorateCookedElement(
        (cooked, helper) => decorateArtefacts(
          cooked,
          (key, options) => i18n(themePrefix(key), options),
          parserModule,
          () => iconElement("up-right-from-square"),
          mapModule,
          {
            post: helper?.model,
            loadingPolicy,
            openWide: (model) => container.lookup("service:modal").show(WideArtefact, { model }),
            linkIcon: () => iconElement("link"),
            searchIcon: () => iconElement("magnifying-glass"),
          }
        ),
        { id: "openehr-artefact" }
      );
    });
  },
};
