import React, { Component } from "react";
import PropTypes from "prop-types";
import { Button, Modal, Popconfirm, Tooltip, message } from "antd";
import { LockOutlined, UnlockOutlined } from "@ant-design/icons";
import { withTranslation } from "react-i18next";
import GdcTokenPrompt from "../gdcTokenPrompt";
import {
  isControlled,
  isUnlocked,
  lock,
  unlock,
} from "../../services/controlledAccess";
import {
  clearGdcToken,
  getGdcToken,
} from "../../services/alignmentSources/GdcSliceAlignmentSource";

const DISMISSED_KEY = "gos.controlledPromptDismissed";

/**
 * Shows whether a dataset's controlled files are unlocked, and asks for the
 * GDC token that unlocks them. Renders nothing for other datasets. Data already
 * on screen may be the open version, so the page reloads when access changes.
 */
export class ControlledAccessButton extends Component {
  state = { open: false, working: false };

  componentDidMount() {
    this.start();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.dataset?.id !== this.props.dataset?.id) this.start();
  }

  start = async () => {
    const { dataset } = this.props;
    if (!isControlled(dataset) || isUnlocked()) return;
    if (!getGdcToken()) {
      if (!window.sessionStorage.getItem(DISMISSED_KEY)) {
        this.setState({ open: true });
      }
      return;
    }
    // A remembered token only needs its access renewed.
    this.setState({ working: true });
    try {
      await unlock(dataset);
      this.reload();
    } catch (error) {
      if (error.refused) clearGdcToken();
      this.setState({ working: false, open: !!error.refused });
    }
  };

  reload = () => window.location.reload();

  handleSubmit = async (token) => {
    await unlock(this.props.dataset, token);
    this.reload();
  };

  handleDismiss = () => {
    window.sessionStorage.setItem(DISMISSED_KEY, "1");
    this.setState({ open: false });
  };

  handleLock = async () => {
    window.sessionStorage.setItem(DISMISSED_KEY, "1");
    try {
      await lock(this.props.dataset);
      this.reload();
    } catch (error) {
      message.error(this.props.t("components.controlled-access.lock-failed"));
    }
  };

  render() {
    const { t, dataset } = this.props;
    const { open, working } = this.state;
    if (!isControlled(dataset)) return null;

    if (isUnlocked()) {
      return (
        <Popconfirm
          title={t("components.controlled-access.lock-title")}
          description={t("components.controlled-access.lock-description")}
          okText={t("components.controlled-access.lock")}
          placement="bottomRight"
          onConfirm={this.handleLock}
        >
          <Button size="small" icon={<UnlockOutlined />}>
            {t("components.controlled-access.unlocked")}
          </Button>
        </Popconfirm>
      );
    }

    return (
      <>
        <Tooltip title={t("components.controlled-access.locked-tooltip")}>
          <Button
            size="small"
            icon={<LockOutlined />}
            loading={working}
            onClick={() => this.setState({ open: true })}
          >
            {working
              ? t("components.controlled-access.unlocking")
              : t("components.controlled-access.locked")}
          </Button>
        </Tooltip>
        <Modal
          open={open}
          onCancel={this.handleDismiss}
          width={720}
          footer={
            <Button onClick={this.handleDismiss}>
              {t("components.controlled-access.continue")}
            </Button>
          }
        >
          <GdcTokenPrompt onSubmit={this.handleSubmit} />
        </Modal>
      </>
    );
  }
}
ControlledAccessButton.propTypes = {
  dataset: PropTypes.object,
  t: PropTypes.func.isRequired,
};

export default withTranslation("common")(ControlledAccessButton);
