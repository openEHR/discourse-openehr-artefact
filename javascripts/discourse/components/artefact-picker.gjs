// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { action } from "@ember/object";
import DModal from "discourse/components/d-modal";
import { i18n } from "discourse-i18n";
import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { on } from "@ember/modifier";
import { fn } from "@ember/helper";
import { browseRepository, searchRepositories } from "../lib/catalogue";
import { buildWrap, CKM, sourceFromUrl, VIEWS } from "../lib/source";
import { isPinned, pinRevision } from "../lib/revisions";
import { shouldAutoLoad } from "../lib/visible-load";

export default class ArtefactPicker extends Component {
  @tracked url = "";
  @tracked view = "tree";
  @tracked loadMode = "default";
  @tracked host = "github";
  @tracked filter = "";
  @tracked repositories = [];
  @tracked repository = null;
  @tracked files = [];
  @tracked loading = false;
  @tracked error = "";
  @tracked hasResults = false;
  @tracked pinning = false;
  @tracked pinError = false;
  request = 0;
  controller = null;
  pinController = null;

  get validSource() {
    return sourceFromUrl(this.url);
  }

  get cannotInsert() {
    return !this.validSource || this.pinning;
  }

  get pinned() {
    return isPinned(this.validSource);
  }

  get cannotPin() {
    return !this.validSource || this.pinning;
  }

  get matches() {
    const entries = this.repository ? this.files : this.repositories;
    const terms = this.filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter((entry) => {
      const text = (entry.path ?? `${entry.label} ${entry.description ?? ""}`).toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  }

  get results() {
    return this.matches.slice(0, 60);
  }

  get moreMatches() {
    return this.matches.length > 60;
  }

  get views() {
    return VIEWS.map((id) => ({ id, label: i18n(themePrefix(`views.${id}`)), selected: id === this.view }));
  }

  get canChooseLoading() {
    return shouldAutoLoad("auto", this.args.model.loadingPolicy);
  }

  get loadingModes() {
    return ["default", "auto", "manual"].map((id) => ({ id, label: i18n(themePrefix(`picker.load_${id}`)), selected: id === this.loadMode }));
  }

  get loadsAutomatically() {
    return shouldAutoLoad(this.loadMode, this.args.model.loadingPolicy);
  }

  @action changeHost(event) {
    this.host = event.target.value;
    this.clearResults();
  }

  @action changeView(event) {
    this.view = event.target.value;
  }

  @action changeLoadMode(event) {
    this.loadMode = event.target.value;
  }

  @action changeFilter(event) {
    this.filter = event.target.value;
  }

  @action changeUrl(event) {
    this.setUrl(event.target.value);
  }

  setUrl(url) {
    this.pinController?.abort();
    this.pinController = null;
    this.pinning = false;
    this.pinError = false;
    this.url = url;
  }

  @action async pin() {
    if (this.cannotPin || this.pinned) { return; }
    const controller = new AbortController();
    this.pinController = controller;
    this.pinning = true;
    this.pinError = false;
    try {
      const url = await pinRevision(this.url, controller.signal);
      if (this.pinController === controller) { this.url = url; }
    } catch {
      if (this.pinController === controller) { this.pinError = true; }
    } finally {
      if (this.pinController === controller) {
        this.pinController = null;
        this.pinning = false;
      }
    }
  }

  clearResults() {
    this.controller?.abort();
    this.request++;
    this.repository = null;
    this.repositories = [];
    this.files = [];
    this.filter = "";
    this.error = "";
    this.hasResults = false;
    this.loading = false;
  }

  @action async search() {
    this.clearResults();
    this.loading = true;
    const request = this.request;
    this.controller = new AbortController();
    try {
      const { repos, partial } = await searchRepositories(this.host, this.controller.signal);
      if (request === this.request) {
        this.repositories = repos;
        this.error = partial ? i18n(themePrefix("picker.partial")) : "";
        this.hasResults = true;
      }
    } finally {
      if (request === this.request) {
        this.loading = false;
      }
    }
  }

  @action browseCkm() {
    return this.browse({ ...CKM, label: `${CKM.owner}/${CKM.repo}` });
  }

  @action async browse(repo) {
    this.controller?.abort();
    const request = ++this.request;
    this.repository = repo;
    this.filter = "";
    this.error = "";
    this.loading = true;
    this.hasResults = false;
    try {
      const files = await browseRepository(repo);
      if (request === this.request) {
        this.files = files;
        this.hasResults = true;
      }
    } catch {
      if (request === this.request) {
        this.error = i18n(themePrefix("picker.files_error"));
      }
    } finally {
      if (request === this.request) {
        this.loading = false;
      }
    }
  }

  @action back() {
    this.request++;
    this.repository = null;
    this.loading = false;
    this.filter = "";
    this.error = "";
    this.hasResults = this.repositories.length > 0;
  }

  @action selectFile(file) {
    this.setUrl(file.url);
  }

  @action insert(event) {
    event?.preventDefault();
    if (this.cannotInsert) { return; }
    const wrap = buildWrap(this.url, this.view, this.loadMode);
    if (wrap) {
      this.args.model.toolbarEvent.addText(wrap);
      this.args.closeModal();
    }
  }

  willDestroy() {
    super.willDestroy();
    this.request++;
    this.controller?.abort();
    this.pinController?.abort();
    this.pinController = null;
  }

  <template>
    <DModal @title={{i18n (themePrefix "picker.title")}} @closeModal={{@closeModal}} class="openehr-picker">
      <:body>
        <section class="openehr-picker__browse">
          <h3>{{i18n (themePrefix "picker.browse")}}</h3>
          <div class="openehr-picker__actions">
            <label class="openehr-picker__field">
              <span>{{i18n (themePrefix "picker.host")}}</span>
              <select {{on "change" this.changeHost}}>
                <option value="github">GitHub</option>
                <option value="gitlab">GitLab</option>
                <option value="codeberg">Codeberg</option>
              </select>
            </label>
            <button type="button" class="btn btn-default" disabled={{this.loading}} {{on "click" this.search}}>{{i18n (themePrefix "picker.search")}}</button>
            <button type="button" class="btn btn-default" disabled={{this.loading}} {{on "click" this.browseCkm}}>{{i18n (themePrefix "picker.ckm")}}</button>
          </div>
          {{#if this.repository}}
            <div class="openehr-picker__actions">
              <button type="button" class="btn btn-default" {{on "click" this.back}}>{{i18n (themePrefix "picker.back")}}</button>
              <strong>{{this.repository.label}}</strong>
            </div>
          {{/if}}
          <div role="status">
            {{#if this.loading}}<p>{{i18n (themePrefix "picker.loading")}}</p>{{/if}}
            {{#if this.error}}<p class="openehr-picker__error">{{this.error}}</p>{{/if}}
          </div>
          {{#if this.hasResults}}
            <label class="openehr-picker__field">
              <span>{{#if this.repository}}{{i18n (themePrefix "picker.filter_files")}}{{else}}{{i18n (themePrefix "picker.filter_repos")}}{{/if}}</span>
              <input type="search" value={{this.filter}} {{on "input" this.changeFilter}} />
            </label>
            <ul class="openehr-picker__results">
              {{#each this.results as |entry|}}
                <li>
                  {{#if this.repository}}
                    <button type="button" class="btn btn-flat" {{on "click" (fn this.selectFile entry)}}>{{entry.name}}<small>{{entry.path}}</small></button>
                  {{else}}
                    <button type="button" class="btn btn-flat" {{on "click" (fn this.browse entry)}}>{{entry.label}}<small>{{entry.description}}</small></button>
                  {{/if}}
                </li>
              {{else}}
                <li>{{i18n (themePrefix "picker.empty")}}</li>
              {{/each}}
            </ul>
            {{#if this.moreMatches}}<p>{{i18n (themePrefix "picker.more")}}</p>{{/if}}
          {{/if}}
        </section>

        <form id="openehr-picker-form" class="openehr-picker__source" {{on "submit" this.insert}}>
          <label class="openehr-picker__field">
            <span>{{i18n (themePrefix "picker.url")}}</span>
            <input type="url" value={{this.url}} maxlength="2048" {{on "input" this.changeUrl}} />
          </label>
          {{#if this.url}}
            {{#unless this.validSource}}
              <p class="openehr-picker__error" role="status">{{i18n (themePrefix "picker.url_error")}}</p>
            {{/unless}}
          {{/if}}
          <div class="openehr-picker__actions">
            <label class="openehr-picker__field">
              <span>{{i18n (themePrefix "picker.initial_view")}}</span>
              <select {{on "change" this.changeView}}>
                {{#each this.views as |view|}}
                  <option value={{view.id}} selected={{view.selected}}>{{view.label}}</option>
                {{/each}}
              </select>
            </label>
            {{#if this.validSource}}
              {{#unless this.pinned}}
                <button type="button" class="btn btn-default" disabled={{this.cannotPin}} {{on "click" this.pin}}>{{i18n (themePrefix "picker.pin")}}</button>
              {{/unless}}
              <span class="openehr-picker__pin-status" role="status">
                {{#if this.pinned}}{{i18n (themePrefix "picker.pinned")}}{{else if this.pinning}}{{i18n (themePrefix "picker.pinning")}}{{else if this.pinError}}{{i18n (themePrefix "picker.pin_error")}}{{/if}}
              </span>
            {{/if}}
          </div>
          {{#if this.canChooseLoading}}
            <label class="openehr-picker__field">
              <span>{{i18n (themePrefix "picker.loading_mode")}}</span>
              <select {{on "change" this.changeLoadMode}}>
                {{#each this.loadingModes as |mode|}}
                  <option value={{mode.id}} selected={{mode.selected}}>{{mode.label}}</option>
                {{/each}}
              </select>
            </label>
            {{#if this.loadsAutomatically}}
              <p class="openehr-picker__loading-note" role="status">{{i18n (themePrefix "picker.load_privacy")}}</p>
            {{/if}}
          {{/if}}
        </form>
      </:body>
      <:footer>
        <button type="submit" form="openehr-picker-form" class="btn btn-primary" disabled={{this.cannotInsert}}>{{i18n (themePrefix "picker.insert")}}</button>
      </:footer>
    </DModal>
  </template>
}
