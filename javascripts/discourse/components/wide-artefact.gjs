// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { modifier } from "ember-modifier";
import DModal from "discourse/components/d-modal";

const mount = modifier((element, [attach, close]) => attach(element, close));

<template>
  <DModal
    @title={{@model.title}}
    @closeModal={{@closeModal}}
    @hideFooter={{true}}
    @submitOnEnter={{false}}
    class="openehr-wide-artefact"
  >
    <:body>
      <div {{mount @model.attach @closeModal}}></div>
    </:body>
  </DModal>
</template>
